import React, { memo } from "react";
import { renderToString } from "react-dom/server";

const TodoItem = memo(function TodoItem({ todo, editing }) {
  const cls = [todo.completed ? "completed" : "", editing ? "editing" : ""].filter(Boolean).join(" ");
  return (
    <li className={cls} data-id={todo.id}>
      <div className="view">
        <input className="toggle" type="checkbox" checked={todo.completed} readOnly />
        <label>{todo.title}</label>
        <span className="priority">{todo.priority}</span>
        <button className="destroy" aria-label={`Delete ${todo.title}`} />
      </div>
      {editing ? <input className="edit" defaultValue={todo.title} /> : null}
    </li>
  );
});

function TodoFooter({ activeCount, completedCount, filter }) {
  const filters = [
    { key: "all", label: "All", href: "#/" },
    { key: "active", label: "Active", href: "#/active" },
    { key: "completed", label: "Completed", href: "#/completed" },
  ];
  return (
    <footer className="footer">
      <span className="todo-count">
        <strong>{activeCount}</strong> {activeCount === 1 ? "item" : "items"} left
      </span>
      <ul className="filters">
        {filters.map((f) => (
          <li key={f.key}>
            <a className={filter === f.key ? "selected" : ""} href={f.href}>
              {f.label}
            </a>
          </li>
        ))}
      </ul>
      {completedCount > 0 ? (
        <button className="clear-completed">Clear completed ({completedCount})</button>
      ) : null}
    </footer>
  );
}

function TodoApp({ todos, filter, editingId }) {
  let activeCount = 0;
  let completedCount = 0;
  const visible = [];
  for (let i = 0; i < todos.length; i++) {
    const t = todos[i];
    if (t.completed) completedCount++;
    else activeCount++;
    if (
      filter === "all" ||
      (filter === "active" && !t.completed) ||
      (filter === "completed" && t.completed)
    ) {
      visible.push(t);
    }
  }

  return (
    <section className="todoapp">
      <header className="header">
        <h1>todos</h1>
        <input className="new-todo" placeholder="What needs to be done?" readOnly value="" />
      </header>
      {todos.length > 0 ? (
        <section className="main">
          <input id="toggle-all" className="toggle-all" type="checkbox" checked={activeCount === 0} readOnly />
          <label htmlFor="toggle-all">Mark all as complete</label>
          <ul className="todo-list">
            {visible.map((todo) => (
              <TodoItem key={todo.id} todo={todo} editing={todo.id === editingId} />
            ))}
          </ul>
        </section>
      ) : null}
      {todos.length > 0 ? (
        <TodoFooter activeCount={activeCount} completedCount={completedCount} filter={filter} />
      ) : null}
    </section>
  );
}

const PRIORITIES = ["low", "medium", "high", "urgent"];

export function runIteration() {
  let todos = [];
  let totalHtml = 0;

  // 1. Add 200 items in batches, rendering after every 50 items.
  for (let i = 1; i <= 200; i++) {
    todos.push({
      id: i,
      title: `Implement milestone task #${i} with full test coverage`,
      completed: false,
      priority: PRIORITIES[i % PRIORITIES.length],
    });
    if (i % 50 === 0) {
      totalHtml += renderToString(<TodoApp todos={todos} filter="all" editingId={null} />).length;
    }
  }

  // 2. Toggle every 2nd item complete and render all/active/completed filters.
  todos = todos.map((t, idx) => (idx % 2 === 0 ? { ...t, completed: true } : t));
  totalHtml += renderToString(<TodoApp todos={todos} filter="all" editingId={17} />).length;
  totalHtml += renderToString(<TodoApp todos={todos} filter="active" editingId={null} />).length;
  totalHtml += renderToString(<TodoApp todos={todos} filter="completed" editingId={null} />).length;

  // 3. Edit titles on every 5th item and toggle every 3rd item.
  todos = todos.map((t, idx) => ({
    ...t,
    completed: idx % 3 === 0 ? !t.completed : t.completed,
    title: idx % 5 === 0 ? `${t.title} [revised]` : t.title,
  }));
  totalHtml += renderToString(<TodoApp todos={todos} filter="all" editingId={40} />).length;

  // 4. Clear completed items and render remaining active list.
  todos = todos.filter((t) => !t.completed);
  totalHtml += renderToString(<TodoApp todos={todos} filter="active" editingId={null} />).length;

  // 5. Mark all remaining complete and clear all.
  todos = todos.map((t) => ({ ...t, completed: true }));
  totalHtml += renderToString(<TodoApp todos={todos} filter="completed" editingId={null} />).length;
  todos = [];
  totalHtml += renderToString(<TodoApp todos={todos} filter="all" editingId={null} />).length;

  return totalHtml;
}

export function validate(result) {
  if (typeof result !== "number" || result < 250_000) {
    throw new Error("Unexpected React TodoMVC SSR output size: " + result);
  }
}
