// Shop artwork is loaded only by screens that draw it.
// Daily deals and account startup use catalog.ts, which stores these keys as strings.

const art: Record<string, any> = {
  plushie_nova_front: require("../assets/shop/plushie_nova_pajamas_front.png"),
  plushie_nova_back: require("../assets/shop/plushie_nova_pajamas_back.png"),

  nova_bunny_book_plushie_front: require("../assets/shop/nova_bunny_book_plushie_front.png"),
  nova_bunny_book_plushie_back: require("../assets/shop/nova_bunny_book_plushie_back.png"),

  plushie_star_front: require("../assets/shop/plushie_star_front.png"),
  plushie_star_back: require("../assets/shop/plushie_star_back.png"),

  plushie_bunny_front: require("../assets/shop/plushie_bunny_front.png"),
  plushie_bunny_back: require("../assets/shop/plushie_bunny_back.png"),
  plushie_bunny_front_white: require("../assets/shop/plushie_bunny_front_white.png"),
  plushie_bunny_back_white: require("../assets/shop/plushie_bunny_back_white.png"),

  nova_plushie_devil_front: require("../assets/shop/nova_plushie_devil_front.png"),
  nova_plushie_devil_back: require("../assets/shop/nova_plushie_devil_back.png"),
  nova_plushie_purple_front: require("../assets/shop/nova_plushie_purple_front.png"),
  nova_plushie_purple_back: require("../assets/shop/nova_plushie_purple_back.png"),

  beanie: require("../assets/shop/beanie.png"),
  hoodie: require("../assets/shop/hoodie.png"),
  tee_front: require("../assets/shop/tee_front.png"),
  tee_front_glow: require("../assets/shop/tee_front_glow.png"),
  pajamas: require("../assets/shop/pajamas.png"),
  pajama_bottoms: require("../assets/shop/pajama_bottoms.png"),
  sweat_bottoms: require("../assets/shop/sweat_bottoms.png"),
  hat: require("../assets/shop/hat.png"),

  keychain: require("../assets/shop/keychain.png"),
  lantern_keychain: require("../assets/shop/lantern_keychain.png"),
  stationery: require("../assets/shop/stationery.png"),
  case: require("../assets/shop/case.png"),
  pillow_nova: require("../assets/shop/pillow_nova.png"),
  pillow_lunis: require("../assets/shop/pillow_lunis.png"),
  pillow_nova_product: require("../assets/shop/pillow_nova_product.png"),
  pillow_nova_bedroom: require("../assets/shop/pillow_nova_bedroom.png"),
  pillow_lunis_product: require("../assets/shop/pillow_lunis_product.png"),
  pillow_lunis_bedroom: require("../assets/shop/pillow_lunis_bedroom.png"),

  glow_cursor: require("../assets/shop/glow_cursor.png"),
  orb_cursor: require("../assets/shop/orb_cursor.png"),
  star_trail_cursor: require("../assets/shop/star_trail_cursor.png"),

  neon_theme: require("../assets/shop/neon_theme.png"),
  star_theme: require("../assets/shop/star_theme.png"),
  pink_theme: require("../assets/shop/pink_theme.png"),
  dark_theme: require("../assets/shop/dark_theme.png"),
  mint_theme: require("../assets/shop/mint_theme.png"),
  glitter_theme: require("../assets/shop/glitter_theme.png"),
  theme_black_gold: require("../assets/shop/theme_black_gold.png"),
  theme_crimson_dream: require("../assets/shop/theme_crimson_dream.png"),
  theme_emerald_wave: require("../assets/shop/theme_emerald_wave.png"),
  theme_neon_purple: require("../assets/shop/theme_neon_purple.png"),
  theme_silver_frost: require("../assets/shop/theme_silver_frost.png"),

  coins_1000: require("../assets/shop/coins_1000.png"),
  coins_5000: require("../assets/shop/coins_5000.png"),

  ask_memory_tier1_nova_notes: require("../assets/shop/ask/ask_memory_tier1_nova_notes.png"),
  ask_memory_tier2_nova_journal: require("../assets/shop/ask/ask_memory_tier2_nova_journal.png"),
  ask_memory_tier3_nova_vault: require("../assets/shop/ask/ask_memory_tier3_nova_vault.png"),
  ask_memory_tier4_nova_galaxy_archive: require("../assets/shop/ask/ask_memory_tier4_nova_galaxy_archive.png"),

  ask_personality_calm_focus: require("../assets/shop/ask/ask_personality_calm_focus.png"),
  ask_personality_coach: require("../assets/shop/ask/ask_personality_coach.png"),
  ask_personality_encouraging: require("../assets/shop/ask/ask_personality_encouraging.png"),
  ask_personality_playful: require("../assets/shop/ask/ask_personality_playful.png"),
  ask_personality_storyteller: require("../assets/shop/ask/ask_personality_storyteller.png"),
};

export function resolveCatalogArt(key: string) {
  return art[key] ?? null;
}

export function hydrateShopCatalog<T extends { image?: unknown; meta?: any }>(items: readonly T[]): T[] {
  return items.map((item) => {
    const image = typeof item.image === "string" ? resolveCatalogArt(item.image) : item.image;
    const meta = item.meta && typeof item.meta === "object" ? { ...item.meta } : null;
    if (!meta) return { ...item, image };
    const images = meta.characterImages;
    if (images && typeof images === "object") {
      const characterImages: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(images)) {
        characterImages[name] = typeof value === "string" ? resolveCatalogArt(value) : value;
      }
      meta.characterImages = characterImages;
    }
    const galleries = meta.characterGalleries;
    if (galleries && typeof galleries === "object") {
      const characterGalleries: Record<string, unknown> = {};
      for (const [name, frames] of Object.entries(galleries)) {
        characterGalleries[name] = Array.isArray(frames)
          ? frames.map((frame) => (typeof frame === "string" ? resolveCatalogArt(frame) : frame))
          : frames;
      }
      meta.characterGalleries = characterGalleries;
    }
    return { ...item, image, meta };
  });
}

export function hydrateAltImages(map: Record<string, unknown>): Record<string, any> {
  const resolved: Record<string, any> = {};
  for (const [key, value] of Object.entries(map)) {
    resolved[key] = typeof value === "string" ? resolveCatalogArt(value) : value;
  }
  return resolved;
}
