// Use matched front and back photographs for each color. No rotation sheet.
export const hoodiePhotos: Readonly<Record<string, { front: number; back: number }>> = {
  hoodie_nova: {
    front: require("../../assets/hoodies/hoodie_nova-front.jpg"),
    back: require("../../assets/hoodies/hoodie_nova-back.jpg"),
  },
  hoodie_nova_navy: {
    front: require("../../assets/hoodies/hoodie_nova_navy-front.jpg"),
    back: require("../../assets/hoodies/hoodie_nova_navy-back.jpg"),
  },
  hoodie_nova_maroon: {
    front: require("../../assets/hoodies/hoodie_nova_maroon-front.jpg"),
    back: require("../../assets/hoodies/hoodie_nova_maroon-back.jpg"),
  },
  hoodie_nova_sport_grey: {
    front: require("../../assets/hoodies/hoodie_nova_sport_grey-front.jpg"),
    back: require("../../assets/hoodies/hoodie_nova_sport_grey-back.jpg"),
  },
};
