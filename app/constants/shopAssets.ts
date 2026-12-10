// Older imports keep working, and still receive real image modules.
import { catalog as shopCatalog, altImages as shopAltImages } from "../_lib/catalog";
import { hydrateAltImages, hydrateShopCatalog } from "../_lib/catalogArt";

export const catalog = hydrateShopCatalog(shopCatalog);
export const altImages = hydrateAltImages(shopAltImages);
