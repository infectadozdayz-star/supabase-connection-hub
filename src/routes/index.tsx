import { createFileRoute } from "@tanstack/react-router";

const survivorAsset = "/codex-clipboard-79306372-05fe-4a49-86a0-8d21a01d1be6.png";
const zAsset = "/codex-clipboard-7864be64-0709-494a-846c-7ae17fe71754.png";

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
      src={`/store.html?${new URLSearchParams({ survivor: survivorAsset, z: zAsset }).toString()}`}
      title="Mercado InfectadoZ DayZ"
      style={{ position: "fixed", inset: 0, width: "100%", height: "100dvh", border: 0 }}
    />
  );
}
