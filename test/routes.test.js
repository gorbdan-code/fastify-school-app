import { beforeEach, describe, expect, it } from "vitest";
import helper from "fastify-cli/helper.js";

let app;

beforeEach(async () => {
  app = await helper.build(["--options", "-l", "silent", "app.js"], {});
  return () => app.close();
});

const form = (payload) => ({
  headers: { "content-type": "application/x-www-form-urlencoded" },
  payload: new URLSearchParams(payload).toString(),
});

// Значение фильтра кодируется целиком: в нём встречаются апостроф, пробелы и
// знаки сравнения, а тест должен отправить в приложение ровно эту строку.
const filter = (title) => `/courses?title=${encodeURIComponent(title)}`;

// Сборка стилей проверяется прогоном: её отказ выглядит как успех, потому что
// `main.css` оказывается на месте, а классов из шаблонов в нём нет, и страница
// приходит без оформления.
describe("assets", () => {
  it("отдаёт собранный css с классами из шаблонов", async () => {
    const res = await app.inject({ method: "GET", url: "/assets/main.css" });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain(".max-w-5xl");
    expect(res.payload).toContain(".bg-green-50");
  });
});

describe("courses", () => {
  it("отдаёт список", async () => {
    const res = await app.inject({ method: "GET", url: "/courses" });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain("JavaScript");
  });

  it("отдаёт полный список при пустом фильтре по названию", async () => {
    const full = await app.inject({ method: "GET", url: "/courses" });
    const res = await app.inject({ method: "GET", url: "/courses?title=" });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain("JavaScript");
    expect(res.payload).toContain("Fastify");
    expect(res.payload).toBe(full.payload);
  });

  it("отдаёт 404 на несуществующий курс", async () => {
    const res = await app.inject({ method: "GET", url: "/courses/999" });

    expect(res.statusCode).toBe(404);
  });

  it("создаёт курс", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/courses",
      ...form({ title: "Python", description: "Курс по Python" }),
    });

    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("/courses");

    const list = await app.inject({ method: "GET", url: "/courses" });
    expect(list.payload).toContain("Python");
  });

  it("не создаёт курс с коротким названием", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/courses",
      ...form({ title: "a", description: "" }),
    });

    expect(res.statusCode).toBe(200);

    const list = await app.inject({ method: "GET", url: "/courses" });
    expect(list.payload).not.toContain(">a<");
  });

  it("удаляет курс", async () => {
    const res = await app.inject({ method: "DELETE", url: "/courses/1" });

    expect(res.statusCode).toBe(302);

    const list = await app.inject({ method: "GET", url: "/courses" });
    expect(list.payload).not.toContain("JavaScript");
  });

  it("фильтрует курсы по названию без учёта регистра", async () => {
    const res = await app.inject({ method: "GET", url: filter("java") });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain("JavaScript");
    expect(res.payload).not.toContain("Fastify");
  });

  // Значение фильтра подставлялось в текст SQL конкатенацией, поэтому
  // апостроф ломал запрос, а инъекция обходила условие и выводила строки чужой
  // таблицы. Тесты ниже падают на конкатенации и проходят на
  // параметризованном запросе.
  it("не ломается на апострофе в фильтре", async () => {
    const res = await app.inject({ method: "GET", url: filter("O'Brien") });

    expect(res.statusCode).toBe(200);
    expect(res.payload).not.toContain("JavaScript");
  });

  it("не обходит фильтр через инъекцию", async () => {
    const res = await app.inject({ method: "GET", url: filter("' OR 1=1 --") });

    expect(res.statusCode).toBe(200);
    expect(res.payload).not.toContain("JavaScript");
    expect(res.payload).not.toContain("Fastify");
  });

  it("не выводит данные пользователей через инъекцию", async () => {
    const res = await app.inject({
      method: "GET",
      url: filter("' UNION SELECT id, password, email FROM users --"),
    });

    expect(res.statusCode).toBe(200);
    // В базе лежит пользователь с паролем `admin` и почтой `admin@example.com`.
    expect(res.payload).not.toContain("admin");
  });
});

describe("users", () => {
  it("отдаёт страницу пользователя", async () => {
    const res = await app.inject({ method: "GET", url: "/users/1" });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain("admin@example.com");
  });

  it("не создаёт пользователя с неверным подтверждением пароля", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/users",
      ...form({
        name: "bob",
        email: "bob@example.com",
        password: "secret",
        passwordConfirmation: "other",
      }),
    });

    expect(res.statusCode).toBe(200);

    const list = await app.inject({ method: "GET", url: "/users" });
    expect(list.payload).not.toContain("bob@example.com");
  });
});
