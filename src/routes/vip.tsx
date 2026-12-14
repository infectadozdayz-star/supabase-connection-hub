import { createFileRoute } from "@tanstack/react-router";

const survivorAsset = "/codex-clipboard-949d5cb1-282a-4814-8539-c97d44a2e52f.png";
const zAsset = "/codex-clipboard-7864be64-0709-494a-846c-7ae17fe71754.png";

export const Route = createFileRoute("/vip")({
  head: () => ({
    meta: [
      { title: "VIP Black | InfectadoZ" },
      { name: "description", content: "Veja o que inclui o VIP Black do InfectadoZ: 87 slots e os itens do pacote." },
      { property: "og:title", content: "VIP Black | InfectadoZ" }, { property: "og:description", content: "Veja o que inclui o VIP Black do InfectadoZ: 87 slots e os itens do pacote." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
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
