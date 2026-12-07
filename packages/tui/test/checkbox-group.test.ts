import assert from "node:assert/strict"
import { test } from "node:test"
import { createAgent } from "../src/agent/agent.ts"
import { CheckboxGroup, createKeyReader, createTestApp, type Key } from "../src/index.ts"
import { multiselectPrompt } from "../src/prompt/prompt.ts"

const items = [
  { value: "lint", label: "Lint" },
  { value: "test", label: "Test" },
  { value: "build", label: "Build" },
]

test("Space checks and unchecks; the values keep the items' order; Enter submits", () => {
  const changes: (readonly string[])[] = []
  const submitted: (readonly string[])[] = []
  const app = createTestApp({
    columns: 20,
    rows: 3,
    view: (frame) =>
      CheckboxGroup.Root(
        frame,
        {
          id: "steps",
          items,
          onValueChange: (values) => changes.push(values),
          onSubmit: (values) => submitted.push(values),
        },
        (root) => CheckboxGroup.Content(root, frame.rect),
      ),
  })
  assert.deepEqual(app.screen(), ["◻ Lint", "◻ Test", "◻ Build"])
  app.press("down")
  app.press("down")
  app.press(" ")
  app.press("up")
  app.press("up")
  app.press(" ")
  assert.deepEqual(app.screen(), ["◼ Lint", "◻ Test", "◼ Build"])
  assert.deepEqual(changes, [["build"], ["lint", "build"]])
  app.press(" ")
  app.press("enter")
  assert.deepEqual(submitted, [["build"]])
  // Typeahead moves to an item by its label.
  app.press("t")
  app.press(" ")
  assert.deepEqual(app.screen()[1], "◼ Test")
})

test("a multiselect prompt waits for one when it's required, and leaves the labels", () => {
  const given: (readonly string[] | null)[] = []
  const app = createTestApp({
    columns: 40,
    ...multiselectPrompt({ message: "Run", items, required: true }, (values) => given.push(values)),
  })
  assert.deepEqual(app.screen()[0], "? Run space checks · enter submits")
  app.press("enter")
  assert.deepEqual(app.screen()[0], "? Run check one at least")
  assert.deepEqual(given, [])
  app.press(" ")
  app.press("end")
  app.press(" ")
  app.press("enter")
  assert.deepEqual(given, [["lint", "build"]])
  assert.deepEqual(app.screen(), ["✔ Run Lint, Build", "", "", ""])
})

test("an agent checks items and submits", () => {
  const submitted: (readonly string[])[] = []
  const app = createTestApp({
    columns: 20,
    rows: 3,
    view: (frame) =>
      CheckboxGroup.Root(
        frame,
        { id: "steps", items, onSubmit: (values) => submitted.push(values) },
        (root) => CheckboxGroup.Content(root, frame.rect),
      ),
  })
  const agent = createAgent(app)
  const result = agent.act({
    steps: [
      { ref: "steps", action: "toggle", args: ["test"] },
      { ref: "steps", action: "submit", args: [] },
    ],
  })
  assert.equal(result.ok, true, result.error)
  assert.deepEqual(submitted, [["test"]])
  assert.deepEqual(result.snapshot.components[0]?.state.value, ["test"])
  assert.match(
    agent.act({ steps: [{ ref: "steps", action: "toggle", args: ["x"] }] }).error,
    /no item "x"/,
  )
})

test("a disabled group takes no actions from its api", () => {
  const changes: (readonly string[])[] = []
  const submitted: (readonly string[])[] = []
  let actions:
    | {
        toggle: (value: string, key: Key | null) => boolean
        submit: () => boolean
        navigate: (key: Key) => boolean
      }
    | undefined
  createTestApp({
    columns: 20,
    rows: 3,
    view: (frame) =>
      CheckboxGroup.Root(
        frame,
        {
          id: "steps",
          disabled: true,
          items,
          onValueChange: (value) => changes.push(value),
          onSubmit: (value) => submitted.push(value),
        },
        (root) => {
          actions = root.api
          CheckboxGroup.Content(root, frame.rect)
        },
      ),
  })
  const space = createKeyReader().read(" ")[0] as Key
  assert.equal(actions?.toggle("lint", null), false)
  assert.equal(actions?.submit(), false)
  assert.equal(actions?.navigate(space), false)
  assert.deepEqual(changes, [])
  assert.deepEqual(submitted, [])
})

test("a disabled group refuses agent actions", () => {
  const changes: (readonly string[])[] = []
  const submitted: (readonly string[])[] = []
  const app = createTestApp({
    columns: 20,
    rows: 3,
    view: (frame) =>
      CheckboxGroup.Root(
        frame,
        {
          id: "steps",
          disabled: true,
          items,
          onValueChange: (value) => changes.push(value),
          onSubmit: (value) => submitted.push(value),
        },
        (root) => CheckboxGroup.Content(root, frame.rect),
      ),
  })
  const agent = createAgent(app)
  const toggle = agent.act({ steps: [{ ref: "steps", action: "toggle", args: ["lint"] }] })
  assert.equal(toggle.ok, false)
  assert.match(toggle.error, /it is disabled/)
  assert.deepEqual(toggle.changes, [])
  assert.deepEqual(changes, [])

  const submit = agent.act({ steps: [{ ref: "steps", action: "submit", args: [] }] })
  assert.equal(submit.ok, false)
  assert.match(submit.error, /it is disabled/)
  assert.deepEqual(submitted, [])
  assert.equal(agent.snapshot().components[0]?.state.disabled, true)
})
