import("./app.mjs").catch(() => {
  const loading = document.getElementById("loading");
  loading.setAttribute("role", "alert");
  loading.textContent = "The sample inbox could not load. Reload the page to try again.";
});
