import { createFileRoute } from "@tanstack/react-router";
import survivorAsset from "@/assets/infectadoz-survivor.png";
import zAsset from "@/assets/infectadoz-z.webp";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "InfectadoZ | Mercado DayZ" },
      { name: "description", content: "Loja do InfectadoZ para apoiar o servidor DayZ vanilla, com VIP, bases e veículos." },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <iframe
      src={`/store.html?${new URLSearchParams({ survivor: survivorAsset, z: zAsset }).toString()}` }
      title="Mercado InfectadoZ DayZ"
      style={{ position: "fixed", inset: 0, width: "100%", height: "100dvh", border: 0 }}
    />
  );
}
