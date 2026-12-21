export default async (app, _opts) => {
  // Главная страница. Комментарий добавлен для проверки отмены прогона
  // авторевью: PR не мержится.
  app.get("/", (_req, res) => res.view("index", { flash: res.flash() }));
};
