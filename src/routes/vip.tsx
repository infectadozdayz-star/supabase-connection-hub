import { createFileRoute } from "@tanstack/react-router";
import survivorAsset from "@/assets/infectadoz-survivor.png";
import zAsset from "@/assets/infectadoz-z.webp";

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
      src={`/vip.html?${new URLSearchParams({ survivor: survivorAsset, z: zAsset }).toString()}` }
      title="Detalhes do VIP Black InfectadoZ"
      style={{ position: "fixed", inset: 0, width: "100%", height: "100dvh", border: 0 }}
    />
  );
}
