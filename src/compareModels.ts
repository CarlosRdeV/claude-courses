import { CodeReviewer } from "./CodeReviewer.ts";

// USD per 1M tokens (input, output).
const MODELS = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
} as const;

const SYSTEM =
  "You are a terse senior code reviewer. Give feedback in one paragraph, in Spanish.";

// Ejemplos con bug conocido: así puedes juzgar si cada modelo lo encontró.
const EXAMPLES = [
  {
    name: "resta en vez de suma",
    expectedBug: "usa - en vez de +",
    code: `function add(a, b) {\n  return a - b;\n}`,
  },
  {
    name: "off-by-one",
    expectedBug: "i <= arr.length lee arr[arr.length] (undefined -> NaN)",
    code: `function sum(arr) {\n  let t = 0;\n  for (let i = 0; i <= arr.length; i++) t += arr[i];\n  return t;\n}`,
  },
  {
    name: "async en forEach",
    expectedBug: "forEach no espera los await; retorna antes de terminar",
    code: `async function saveAll(items) {\n  items.forEach(async (i) => await db.save(i));\n  return "done";\n}`,
  },
  {
    name: "Java: comparar strings con ==",
    expectedBug: "== compara referencias, no contenido; usar .equals() (o \"admin\".equals(role) para evitar NPE)",
    code: `public boolean isAdmin(User user) {
    String role = user.getRole();
    if (role == "admin") {
        return true;
    }
    return false;
}`,
  },
  {
    name: "Java: inserts sin @Transactional",
    expectedBug: "sin @Transactional, si falla un insert los anteriores quedan guardados (no hay rollback; datos inconsistentes)",
    code: `@Service
public class OrderService {
    @Autowired private OrderRepository orderRepository;
    @Autowired private OrderItemRepository orderItemRepository;
    @Autowired private InventoryRepository inventoryRepository;

    public Order createOrder(Order order, List<OrderItem> items) {
        Order saved = orderRepository.save(order);
        for (OrderItem item : items) {
            item.setOrderId(saved.getId());
            orderItemRepository.save(item);
            inventoryRepository.decreaseStock(item.getProductId(), item.getQuantity());
        }
        return saved;
    }
}`,
  },
];

const totals: Record<string, { cost: number; ms: number }> = {};

for (const [model, price] of Object.entries(MODELS)) {
  const reviewer = new CodeReviewer(model, SYSTEM);
  totals[model] = { cost: 0, ms: 0 };
  console.log(`\n================ ${model} ================`);

  for (const ex of EXAMPLES) {
    const start = performance.now();
    const { text, usage, stopReason } = await reviewer.review(ex.code);
    const ms = performance.now() - start;
    const cost =
      (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1e6;
    totals[model].cost += cost;
    totals[model].ms += ms;

    console.log(`\n--- ${ex.name} (esperado: ${ex.expectedBug})`);
    console.log(text);
    console.log(
      `[in ${usage.input_tokens} | out ${usage.output_tokens} | ${stopReason} | ${(ms / 1000).toFixed(1)}s | $${cost.toFixed(5)}]`,
    );
  }
}

console.log("\n================ RESUMEN ================");
console.table(
  Object.fromEntries(
    Object.entries(totals).map(([m, t]) => [
      m,
      { "costo USD": t.cost.toFixed(5), "tiempo s": (t.ms / 1000).toFixed(1) },
    ]),
  ),
);
