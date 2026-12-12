import { createFileRoute } from "@tanstack/react-router";

const survivorAsset = "/exec-69e2584f-fd30-4c01-b51a-7ea3ab9a5ecd.png";
const zAsset = "/codex-clipboard-7864be64-0709-494a-846c-7ae17fe71754.png";

export const Route = createFileRoute("/vip")({
  head: () => ({
    meta: [
      { title: "VIP Black | InfectadoZ" },
      { name: "description", content: "Veja o que inclui o VIP Black do InfectadoZ: incluindo 70 slots e os itens do pacote." },
      { property: "og:title", content: "VIP Black | InfectadoZ" }, { property: "og:description", content: "Veja o que inclui o VIP Black do InfectadoZ: incluindo 70 slots e os itens do pacote." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VipPage,
});

function VipPage() {
  return (
    <iframe
      src={`/vip.html?${new URLSearchParams({ survivor: survivorAsset, z: zAsset }).toString()}`}
      title="Detalhes do VIP Black InfectadoZ"
      style={{ position: "fixed", inset: 0, width: "100%", height: "100dvh", border: 0 }}
    />
  );
}
