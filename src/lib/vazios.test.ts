import { test } from "node:test";
import assert from "node:assert/strict";
import { buscarTambem } from "./vazios.ts";

test("buscar também: só do mesmo cliente e de outro pedido", () => {
  const p = [
    { clienteId: "c1", orderId: "o1", quantidade: 1, produto: "Gás P13", numero: 109 },
    { clienteId: "c1", orderId: "o2", quantidade: 2, produto: "Galão 20L", numero: 110 },
    { clienteId: "c2", orderId: "o3", quantidade: 1, produto: "Gás P13", numero: 111 },
    { clienteId: "c4", orderId: "o4", quantidade: 1, produto: "Gás P13", numero: 112 },
    { clienteId: "c4", orderId: "o4", quantidade: 1, produto: "Galão 20L", numero: 112 },
    { clienteId: "c4", orderId: "o5", quantidade: 3, produto: "Gás P45", numero: 113 },
    { clienteId: "c4", orderId: "o6", quantidade: 2, produto: "Gás P13", numero: 114 },
  ];
  assert.equal(buscarTambem(p, "c1", "o9"), "Buscar também 1 vazio de Gás P13 e 2 vazios de Galão 20L, dos pedidos #109 e #110");
  assert.equal(buscarTambem(p, "c1", "o1"), "Buscar também 2 vazios de Galão 20L, do pedido #110");
  // o mesmo pedido não se repete, o mesmo produto soma; três partes com vírgula e "e" só no fim
  assert.equal(buscarTambem(p, "c4", "o9"), "Buscar também 3 vazios de Gás P13, 1 vazio de Galão 20L e 3 vazios de Gás P45, dos pedidos #112, #113 e #114");
  assert.equal(buscarTambem(p, null, "o9"), null);
  assert.equal(buscarTambem(p, "c3", "o9"), null);
});
