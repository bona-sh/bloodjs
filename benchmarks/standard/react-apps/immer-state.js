import { produce } from "immer";

function createInitialStore() {
  const users = {};
  const projects = {};
  const tasks = {};
  const comments = {};
  const taskOrder = [];

  for (let u = 1; u <= 30; u++) {
    const id = `u${u}`;
    users[id] = {
      id,
      name: `Engineer ${u}`,
      role: u % 5 === 0 ? "lead" : "member",
      activeTaskCount: 0,
      preferences: { theme: "dark", digest: true, notifications: { email: true, push: u % 2 === 0 } },
    };
  }

  for (let p = 1; p <= 12; p++) {
    const id = `p${p}`;
    projects[id] = {
      id,
      name: `Project ${p}`,
      status: "active",
      ownerId: `u${1 + (p % 30)}`,
      taskIds: [],
      metrics: { open: 0, done: 0, storyPoints: 0 },
    };
  }

  for (let t = 1; t <= 300; t++) {
    const id = `t${t}`;
    const projectId = `p${1 + (t % 12)}`;
    const assigneeId = `u${1 + (t % 30)}`;
    const points = 1 + (t % 8);
    const done = t % 4 === 0;
    tasks[id] = {
      id,
      projectId,
      assigneeId,
      title: `Task #${t}`,
      status: done ? "done" : "open",
      points,
      tags: t % 2 === 0 ? ["backend", "perf"] : ["frontend"],
      commentIds: [`c${t}`],
    };
    comments[`c${t}`] = {
      id: `c${t}`,
      taskId: id,
      authorId: assigneeId,
      body: `Initial context for task #${t}`,
      reactions: { thumbsUp: t % 5, rocket: t % 3 },
    };
    projects[projectId].taskIds.push(id);
    if (done) projects[projectId].metrics.done++;
    else {
      projects[projectId].metrics.open++;
      users[assigneeId].activeTaskCount++;
    }
    projects[projectId].metrics.storyPoints += points;
    taskOrder.push(id);
  }

  return {
    entities: { users, projects, tasks, comments },
    ui: {
      selectedProjectId: "p1",
      selectedTaskIds: ["t1", "t2", "t3"],
      filter: { status: "all", tag: null, search: "" },
      sort: { field: "points", dir: "desc" },
    },
    taskOrder,
    version: 1,
  };
}

const BASE_STORE = createInitialStore();

export function runIteration() {
  let state = BASE_STORE;

  // Apply 250 realistic Redux-style immutable state updates via Immer produce().
  for (let step = 0; step < 250; step++) {
    const taskId = `t${1 + ((step * 7) % 300)}`;
    const userId = `u${1 + ((step * 3) % 30)}`;

    if (step % 5 === 0) {
      // Toggle task completion and update project + user aggregates.
      state = produce(state, (draft) => {
        const task = draft.entities.tasks[taskId];
        const proj = draft.entities.projects[task.projectId];
        const user = draft.entities.users[task.assigneeId];
        if (task.status === "open") {
          task.status = "done";
          proj.metrics.open--;
          proj.metrics.done++;
          user.activeTaskCount--;
        } else {
          task.status = "open";
          proj.metrics.open++;
          proj.metrics.done--;
          user.activeTaskCount++;
        }
        draft.version++;
      });
    } else if (step % 5 === 1) {
      // Add a new comment and bump reaction counter.
      state = produce(state, (draft) => {
        const cid = `c_new_${step}`;
        draft.entities.comments[cid] = {
          id: cid,
          taskId,
          authorId: userId,
          body: `Follow-up note at step ${step}`,
          reactions: { thumbsUp: 1, rocket: 0 },
        };
        draft.entities.tasks[taskId].commentIds.push(cid);
        draft.version++;
      });
    } else if (step % 5 === 2) {
      // Reassign task and update nested user preference.
      state = produce(state, (draft) => {
        const task = draft.entities.tasks[taskId];
        if (task.status === "open") {
          draft.entities.users[task.assigneeId].activeTaskCount--;
          draft.entities.users[userId].activeTaskCount++;
        }
        task.assigneeId = userId;
        draft.entities.users[userId].preferences.notifications.push = step % 2 === 0;
        draft.version++;
      });
    } else if (step % 5 === 3) {
      // Batch update tags & UI selection.
      state = produce(state, (draft) => {
        const task = draft.entities.tasks[taskId];
        if (!task.tags.includes("triaged")) task.tags.push("triaged");
        draft.ui.selectedProjectId = task.projectId;
        draft.ui.selectedTaskIds = [taskId, `t${1 + ((step + 1) % 300)}`];
        draft.ui.filter.search = `task-${step % 10}`;
        draft.version++;
      });
    } else {
      // Create a new task and prepend to project & global order.
      state = produce(state, (draft) => {
        const newId = `t_new_${step}`;
        const projectId = `p${1 + (step % 12)}`;
        draft.entities.tasks[newId] = {
          id: newId,
          projectId,
          assigneeId: userId,
          title: `Created task ${step}`,
          status: "open",
          points: 1 + (step % 5),
          tags: ["new"],
          commentIds: [],
        };
        draft.entities.projects[projectId].taskIds.push(newId);
        draft.entities.projects[projectId].metrics.open++;
        draft.entities.projects[projectId].metrics.storyPoints += 1 + (step % 5);
        draft.entities.users[userId].activeTaskCount++;
        draft.taskOrder.push(newId);
        draft.version++;
      });
    }
  }

  return state.version * 1000 + state.taskOrder.length + Object.keys(state.entities.comments).length;
}

export function validate(result) {
  // version=251 -> 251000, taskOrder=350, comments=350 -> 251700
  if (result !== 251700) {
    throw new Error("Unexpected Immer state checksum: " + result);
  }
}
