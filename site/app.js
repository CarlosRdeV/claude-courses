document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".grid article").forEach((card) => {
    card.addEventListener("click", () => card.classList.toggle("selected"));
  });
});
