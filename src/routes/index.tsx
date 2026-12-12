import { createFileRoute } from "@tanstack/react-router";

const survivorAsset = "/exec-69e2584f-fd30-4c01-b51a-7ea3ab9a5ecd.png";
const zAsset = "/codex-clipboard-7864be64-0709-494a-846c-7ae17fe71754.png";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "InfectadoZ | Mercado DayZ" },
      { name: "description", content: "Loja do InfectadoZ para apoiar o servidor DayZ vanilla, com VIP, bases e veículos." },
      { property: "og:title", content: "InfectadoZ | Mercado DayZ" }, { property: "og:description", content: "Loja do InfectadoZ para apoiar o servidor DayZ vanilla, com VIP, bases e veículos." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <iframe
      src={`/store.html?${new URLSearchParams({ survivor: survivorAsset, z: zAsset, framing: "waist-v2" }).toString()}`}
      title="Mercado InfectadoZ DayZ"
      style={{ position: "fixed", inset: 0, width: "100%", height: "100dvh", border: 0 }}
    />
  );
}
