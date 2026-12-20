/* =========================================================
   HAG™ — talks to the backend (BACKEND folder, served at /api)
   If the site is hosted apart from the backend, set the address:
   <meta name="hag-api" content="https://api.yourdomain.com">
   ========================================================= */
window.HAGAPI = (() => {
  const meta = document.querySelector('meta[name="hag-api"]');
  const BASE = (meta ? meta.content : "").replace(/\/$/, "") + "/api";

  async function call(method, path, body) {
    let res;
    try {
      res = await fetch(BASE + path, {
        method,
        credentials: meta ? "include" : "same-origin",
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      const err = new Error("Can't reach the HAG server — check your connection and try again");
      err.offline = true;
      throw err;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "Something went wrong — please try again");
      err.status = res.status;
      err.field = data.field;
      throw err;
    }
    return data;
  }
  return {
    get: (p) => call("GET", p),
    post: (p, b = {}) => call("POST", p, b),
    patch: (p, b = {}) => call("PATCH", p, b),
    put: (p, b = {}) => call("PUT", p, b),
    del: (p) => call("DELETE", p, {}),
  };
})();
