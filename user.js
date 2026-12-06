// Shows the visitor's saved name anywhere a page has data-user-name / data-user-initials
(() => {
  let name = "";
  try { name = (localStorage.getItem("tickora_name") || "").trim(); } catch (e) {}
  if (!name) return;
  const initials = name.split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
  document.querySelectorAll("[data-user-name]").forEach(el => (el.textContent = name));
  document.querySelectorAll("[data-user-initials]").forEach(el => (el.textContent = initials));
})();
