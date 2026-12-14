const HOSTS = ["places.googleapis.com", "googleusercontent.com", "ggpht.com"];

/** A Places photo may only follow an HTTPS redirect onto Google's own image hosts. */
export function allowedPlacesPhotoRedirect(location: string): boolean {
  try {
    const url = new URL(location);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    return HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}
