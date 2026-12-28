/*
 * Project: Bloomorrow
 * File: firmware/dream_dock/secrets.example.h
 * Purpose: Provides placeholder Wi-Fi, server URL, and device token settings.
 *
 * Copy this file to secrets.h in the same directory, replace every placeholder,
 * and keep the real secrets.h private. The project ignores that local file.
 */
#pragma once

#define WIFI_SSID    "your-wifi"                 // 2.4 GHz only; a phone hotspot is the most reliable for demos
#define WIFI_PASS    "your-password"

// Cloudflare Tunnel URL (https). For a quick LAN test you can use http://<computer-ip>:3000/api/dock
#define DOCK_URL     "https://dream-garden.your-domain.com/api/dock"

// Printed by `npm run reset-sample-data` (or set DEVICE_TOKEN in server/.env before seeding). Must match devices.device_token.
#define DEVICE_TOKEN "paste-device-token-here"
