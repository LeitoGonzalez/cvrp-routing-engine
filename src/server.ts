import app from "./app.js";

const PORT = Number(process.env.PORT) || 3000;

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`CVRP-TW API + mapa en http://localhost:${PORT}`);
  });
}

export default app;
