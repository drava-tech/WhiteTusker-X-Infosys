// Where the site is served from: vite.config.js `base`, '/infosys-x-thewhitetusker/' on
// drava.technology (or '/' at the root of a host). Every address of the site's own files and pages
// is made with url(), so it works under either.
export const BASE = import.meta.env.BASE_URL;

/** The address of one of the site's own files or pages, e.g. url('cms/logo.svg'). */
export const url = (path) => BASE + path.replace(/^\//, '');
