import { createFileRoute } from "@tanstack/react-router";

const survivorAsset = "/codex-clipboard-79306372-05fe-4a49-86a0-8d21a01d1be6.png";
const zAsset = "/codex-clipboard-7864be64-0709-494a-846c-7ae17fe71754.png";

export const Route = createFileRoute("/vip")({
  head: () => ({
    meta: [
      { title: "VIP Black | InfectadoZ" },
      { name: "description", content: "Veja o que inclui o VIP Black do InfectadoZ: incluindo 70 slots e os itens do pacote." },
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
