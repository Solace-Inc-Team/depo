import { BadgeCheck, MonitorSmartphone, Users, WifiOff } from "lucide-react";
import { InView } from "@/components/in-view";

// Os quatro fatos curtos da página atual, logo abaixo do Painel: são as objeções que o dono tem antes de rolar mais.
const fatos = [
  { icone: WifiOff, t: "Funciona sem internet", d: "A entrega confirmada no celular sobe sozinha quando o sinal volta." },
  { icone: MonitorSmartphone, t: "Nada para instalar", d: "Abre no navegador do computador e do celular." },
  { icone: Users, t: "4 perfis de acesso", d: "Dono, caixa, atendente e entregador, cada um no seu." },
  { icone: BadgeCheck, t: "Acerto no centavo", d: "O sistema já sabe quanto cada entregador tem que apresentar." },
];

const atraso = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

export function Fatos() {
  return (
    <section className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
      <InView>
        <ul className="fatos grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {fatos.map(({ icone: Icone, t, d }, i) => (
            <li key={t} style={atraso(i * 90)} className="fato">
              <Icone size={18} strokeWidth={1.75} className="text-accent" aria-hidden="true" />
              <p className="mt-3 text-[15px] font-semibold tracking-[-0.01em]">{t}</p>
              <p className="mt-1 text-[14px] leading-relaxed text-muted">{d}</p>
            </li>
          ))}
        </ul>
      </InView>
    </section>
  );
}
