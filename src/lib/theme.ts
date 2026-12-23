/** Where the picked mode is kept in the browser. Nothing there means "match the device". */
export const THEME_KEY = "theme";
export const DARK = "(prefers-color-scheme: dark)";

/** Runs in the head before the first paint, so a dark page never flashes white. */
export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}document.documentElement.dataset.theme=t==="dark"||t==="light"?t:matchMedia("${DARK}").matches?"dark":"light"})()`;
