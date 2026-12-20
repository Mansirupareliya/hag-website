/* runs first in <head>: skip the 0–100 loader after the first visit of a session */
try {
  if (document.currentScript.dataset.page === "home") {
    if (sessionStorage.getItem("hagLoaded")) document.documentElement.classList.add("no-pre");
  } else {
    sessionStorage.setItem("hagLoaded", "1");
  }
} catch (e) {}
