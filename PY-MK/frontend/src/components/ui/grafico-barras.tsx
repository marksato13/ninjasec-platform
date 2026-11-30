"use client";

// Gráfico de una sola serie sobre Recharts, la librería de shadcn/ui charts.
// Todo valor se puede leer sin el puntero: «Ver datos» abre la tabla.
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type Dato = { nombre: string; valor: number };

const TEXTO = { fill: "var(--muted)", fontSize: 12 };

type Props = {
  titulo: string;
  descripcion: string;
  unidad: string;
  datos: Dato[];
  /** "filas" compara categorías; "columnas" sigue el tiempo. */
  forma: "filas" | "columnas";
  aviso?: string;
};

export function GraficoBarras({ titulo, descripcion, unidad, datos, forma, aviso }: Props) {
  const filas = forma === "filas";
  return (
    <Card>
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
        <CardDescription>{descripcion}</CardDescription>
      </CardHeader>
      {aviso ? (
        <p className="m-0 text-sm text-muted-foreground" role="status">{aviso}</p>
      ) : (
        <>
          <div role="group" aria-label={`${titulo}. Los valores están en «Ver datos».`}>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart
                accessibilityLayer
                data={datos}
                layout={filas ? "vertical" : "horizontal"}
                margin={{ top: 8, right: filas ? 28 : 4, bottom: 0, left: 0 }}
              >
                {filas ? null : <CartesianGrid vertical={false} stroke="var(--line)" />}
                {filas ? (
                  <>
                    <XAxis type="number" hide allowDecimals={false} />
                    <YAxis type="category" dataKey="nombre" width={128} axisLine={false} tickLine={false} tick={TEXTO} />
                  </>
                ) : (
                  <>
                    <XAxis dataKey="nombre" axisLine={false} tickLine={false} tick={TEXTO} minTickGap={16} />
                    <YAxis width={28} allowDecimals={false} axisLine={false} tickLine={false} tick={TEXTO} />
                  </>
                )}
                <Tooltip
                  cursor={{ fill: "var(--row-hover)" }}
                  isAnimationActive={false}
                  formatter={(valor) => [String(valor), unidad]}
                  contentStyle={{ background: "var(--panel-strong)", border: "1px solid var(--line-active)", borderRadius: 10 }}
                  labelStyle={{ color: "var(--muted)" }}
                  itemStyle={{ color: "var(--text)", fontWeight: 600 }}
                />
                <Bar dataKey="valor" name={unidad} fill="var(--chart)" maxBarSize={24} radius={filas ? [0, 4, 4, 0] : [4, 4, 0, 0]} isAnimationActive={false}>
                  {filas ? <LabelList dataKey="valor" position="right" fill="var(--text)" fontSize={12} /> : null}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Accordion type="single" collapsible className="mt-3">
            <AccordionItem value="datos">
              <AccordionTrigger>Ver datos</AccordionTrigger>
              <AccordionContent>
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">{titulo}</caption>
                  <thead><tr><th scope="col" className="py-1 font-medium">Grupo</th><th scope="col" className="py-1 text-right font-medium">{unidad}</th></tr></thead>
                  <tbody>
                    {datos.map((d) => (
                      <tr key={d.nombre}><th scope="row" className="py-1 font-normal">{d.nombre}</th><td className="py-1 text-right tabular-nums">{d.valor}</td></tr>
                    ))}
                  </tbody>
                </table>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </>
      )}
    </Card>
  );
}
