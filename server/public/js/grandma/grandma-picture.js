/**
 * Project: Bloomorrow
 * File: server/public/js/grandma/grandma-picture.js
 * Purpose: Changes Grandma's expression while preserving the original on image-load failure.
 */
export function setGrandmaPicture(img, name) {
  if (img.dataset.name === name) return;
  img.dataset.name = name;
  img.dataset.original ??= img.src;
  img.onerror = () => { img.onerror = null; img.src = img.dataset.original; };
  img.src = name ? `images/grandma/${name}.png` : img.dataset.original;
}