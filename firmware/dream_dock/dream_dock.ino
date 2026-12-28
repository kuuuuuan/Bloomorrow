/*
  Project: Bloomorrow
  File: firmware/dream_dock/dream_dock.ino
  Purpose: Reads the dock switch and reports phone state to the server.

  Board: "ESP32 D1 Mini" (ESP32) or "D1 Mini" (ESP8266). The right libraries are picked automatically.

  Wiring (switch uses the internal pull-up, pressed = LOW = phone docked):
    switch COM -> GND
    switch NO  -> GPIO 26 (ESP32)  /  GPIO 14 (D5 on ESP8266 D1 Mini)
    optional: built-in LED shows the docked state

  Serial Monitor: 115200 baud. Logs Wi-Fi state, switch state and every HTTP result.

  Copy secrets.example.h to secrets.h and fill in Wi-Fi, URL and the device token printed by `npm run reset-sample-data`.
*/
#include "secrets.h"

// ---------- Board-specific networking and pin definitions ----------
#if defined(ESP8266)
  #include <ESP8266WiFi.h>
  #include <ESP8266HTTPClient.h>
  #include <WiFiClientSecureBearSSL.h>
  const int SWITCH_PIN = 14;            // GPIO14 is D5 on ESP8266 D1 Mini; also works with Generic ESP8266
  const int LED_PIN = LED_BUILTIN;      // D4, LOW = on
  const bool LED_ACTIVE_LOW = true;
#else
  #include <WiFi.h>
  #include <HTTPClient.h>
  #include <WiFiClientSecure.h>
  const int SWITCH_PIN = 26;
  #ifdef LED_BUILTIN
    const int LED_PIN = LED_BUILTIN;
  #else
    const int LED_PIN = 2;
  #endif
  const bool LED_ACTIVE_LOW = false;
#endif

// ---------- Debounce, heartbeat, and retry timing ----------
const unsigned long STABLE_MS = 1500;
const unsigned long HEARTBEAT_MS = 60000;
const unsigned long RETRY_MS = 2000;
const unsigned long WIFI_RETRY_MS = 10000;
const unsigned long WIFI_CONNECT_TIMEOUT_MS = 20000;

bool reported = false;           // last state the server accepted
bool lastRead = false;           // current raw switch reading
bool stableRead = false;         // debounced switch reading
bool wifiConnectInProgress = false;
unsigned long changedAt = 0;
unsigned long lastSent = 0;
unsigned long lastAttempt = 0;
unsigned long wifiConnectStartedAt = 0;
unsigned long lastWifiStartAt = 0;
uint8_t lastLoggedWifiStatus = 255;

// ---------- Switch, LED, and diagnostic helpers ----------
void setLed(bool on) { digitalWrite(LED_PIN, (on ^ LED_ACTIVE_LOW) ? HIGH : LOW); }

bool readDocked() { return digitalRead(SWITCH_PIN) == LOW; }   // pressed = LOW = phone in the dock

const char* wifiStatusName(uint8_t status) {
  switch (status) {
    case WL_IDLE_STATUS: return "IDLE";
    case WL_NO_SSID_AVAIL: return "SSID_NOT_FOUND";
    case WL_SCAN_COMPLETED: return "SCAN_COMPLETED";
    case WL_CONNECTED: return "CONNECTED";
    case WL_CONNECT_FAILED: return "CONNECT_FAILED";
    case WL_CONNECTION_LOST: return "CONNECTION_LOST";
    case WL_DISCONNECTED: return "DISCONNECTED";
    default: return "UNKNOWN";
  }
}

void logWifiState() {
  const uint8_t status = static_cast<uint8_t>(WiFi.status());
  if (status == lastLoggedWifiStatus) return;
  lastLoggedWifiStatus = status;
  Serial.printf("[Wi-Fi] STATE: %s (%u)\n", wifiStatusName(status), status);

  if (status == WL_CONNECTED) {
    wifiConnectInProgress = false;
    const String ip = WiFi.localIP().toString();
    const String mask = WiFi.subnetMask().toString();
    const String gateway = WiFi.gatewayIP().toString();
    const String dns = WiFi.dnsIP().toString();
    Serial.printf("[Wi-Fi] DETAILS: IP=%s MASK=%s GATEWAY=%s DNS=%s RSSI=%d dBm\n",
      ip.c_str(), mask.c_str(), gateway.c_str(), dns.c_str(), WiFi.RSSI());
  }
}

// ---------- Wi-Fi connection lifecycle ----------
void startWifiConnection() {
  WiFi.mode(WIFI_STA);
  Serial.printf("[Wi-Fi] CONNECTING to SSID \"%s\" (2.4 GHz)...\n", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  wifiConnectStartedAt = millis();
  lastWifiStartAt = wifiConnectStartedAt;
  wifiConnectInProgress = true;
}

void maintainWifiConnection() {
  logWifiState();
  if (WiFi.status() == WL_CONNECTED) return;

  if (wifiConnectInProgress && millis() - wifiConnectStartedAt >= WIFI_CONNECT_TIMEOUT_MS) {
    Serial.println("[Wi-Fi] CONNECT TIMEOUT; will retry.");
    wifiConnectInProgress = false;
    lastWifiStartAt = millis();
  }
  if (!wifiConnectInProgress && millis() - lastWifiStartAt >= WIFI_RETRY_MS) {
    startWifiConnection();
  }
}

void logSwitchState(const char* label, bool docked) {
  Serial.printf("[SWITCH] %s: %s, GPIO level=%s, docked=%d\n",
    label, docked ? "PRESSED" : "RELEASED", docked ? "LOW" : "HIGH", docked);
}

// ---------- Authenticated dock-state request ----------
int postState(bool docked, const char* reason) {
  const char* body = docked ? "{\"docked\":true}" : "{\"docked\":false}";
  HTTPClient http;
  const bool https = strncmp(DOCK_URL, "https", 5) == 0;

  Serial.printf("[HTTP] POST (%s): docked=%d -> %s\n", reason, docked, DOCK_URL);
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[HTTP] NOT SENT: Wi-Fi is not connected.");
    return -1;
  }

#if defined(ESP8266)
  std::unique_ptr<BearSSL::WiFiClientSecure> secure(new BearSSL::WiFiClientSecure);
  WiFiClient plain;
  bool started = false;
  if (https) { secure->setInsecure(); started = http.begin(*secure, DOCK_URL); }   // prototype: no certificate pinning
  else       { started = http.begin(plain, DOCK_URL); }
#else
  WiFiClientSecure secure;
  WiFiClient plain;
  bool started = false;
  if (https) { secure.setInsecure(); started = http.begin(secure, DOCK_URL); }    // prototype: no certificate pinning
  else       { started = http.begin(plain, DOCK_URL); }
#endif

  if (!started) {
    Serial.println("[HTTP] FAILED: could not initialize URL. Check DOCK_URL.");
    return -1;
  }

  http.setTimeout(8000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  const int code = http.POST(body);
  if (code > 0) {
    const String response = http.getString();
    Serial.printf("[HTTP] RESPONSE: %d (%s)\n", code, code >= 200 && code < 300 ? "SUCCESS" : "SERVER ERROR");
    if (response.length()) Serial.printf("[HTTP] BODY: %s\n", response.c_str());
    if (code == 401) Serial.println("[HTTP] CHECK: DEVICE_TOKEN does not match the server devices table.");
  } else {
    Serial.printf("[HTTP] CONNECTION ERROR: %d (%s)\n", code, http.errorToString(code).c_str());
    Serial.println("[HTTP] CHECK: server is running, DOCK_URL host/port is correct, and the PC firewall allows port 3000.");
  }
  http.end();
  return code;
}

// ---------- Arduino initialization and cooperative main loop ----------
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println();
  Serial.println("========== Dream Garden dock boot ==========");
  Serial.println("[BOOT] Serial Monitor: 115200 baud");
#if defined(ESP8266)
  Serial.println("[BOOT] Target: ESP8266; switch pin GPIO14 (D5 on D1 Mini)");
#else
  Serial.printf("[BOOT] Target: ESP32; switch pin GPIO%d\n", SWITCH_PIN);
#endif
  pinMode(SWITCH_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);

  lastRead = readDocked();
  stableRead = lastRead;
  changedAt = millis();
  reported = !stableRead;               // force an initial sync after the switch debounce
  lastSent = millis();
  logSwitchState("BOOT SAMPLE", stableRead);
  setLed(lastRead);
  startWifiConnection();
}

void loop() {
  const bool now = readDocked();
  if (now != lastRead) {
    lastRead = now;
    changedAt = millis();
    logSwitchState("CHANGE DETECTED (debouncing)", now);
  }

  const bool stable = millis() - changedAt >= STABLE_MS;
  if (stable && stableRead != lastRead) {
    stableRead = lastRead;
    logSwitchState("STABLE", stableRead);
  }
  setLed(now);
  maintainWifiConnection();

  if (WiFi.status() == WL_CONNECTED && stable && stableRead != reported) {
    if (millis() - lastAttempt >= RETRY_MS) {
      lastAttempt = millis();
      const int code = postState(stableRead, "switch state");
      if (code >= 200 && code < 300) {
        reported = stableRead;
        lastSent = millis();
        Serial.printf("[SERVER] STATE ACCEPTED: docked=%d\n", reported);
      }
    }
  } else if (WiFi.status() == WL_CONNECTED && millis() - lastSent >= HEARTBEAT_MS) {
    if (millis() - lastAttempt >= RETRY_MS) {
      lastAttempt = millis();
      const int code = postState(reported, "60-second heartbeat");
      if (code >= 200 && code < 300) lastSent = millis();
    }
  }
  delay(50);
}
