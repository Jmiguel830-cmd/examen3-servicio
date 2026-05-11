const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

let x = 250;

document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") x -= 20;
  if (e.key === "ArrowRight") x += 20;
});

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // jugador
  ctx.fillStyle = "white";
  ctx.fillRect(x, 350, 50, 10);

  requestAnimationFrame(draw);
}

draw();
