// «Мост Outlook» для приложения «Мои карточки» (Windows, классический Outlook).
// Приём: письма с категорией «Мои карточки» (и, если включено, с флажком) из «Входящих» и выбранных папок,
//        а также все новые письма выбранных папок — копией .msg в папку обмена (её забирает приложение).
// Отправка: задания из «На отправку» → настоящие Outlook «Ответить / Ответить всем / Переслать» или новое письмо,
//           окно письма открывается для проверки, «Отправить» нажимает человек. Отправку видим в «Отправленных».
// Обратная связь (1.3): задания "sync" из «На отправку» → в Outlook: прочитано, категории Сегодня/Позже/Жду ответа/Завершено,
//           флажок со сроком, перенос в папку «Завершено» рядом с «Входящими» и обратно.
// Ничего не отправляет само и никуда, кроме папки обмена на этом ПК, данные не передаёт.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace MoiKartochki
{
    static class Program
    {
        const string Ver = "1.3";
        static readonly string AppDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "MoiKartochkiBridge");
        static readonly string SettingsPath = Path.Combine(AppDir, "settings.json");
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 50 * 1024 * 1024 };
        static Settings S;
        static NotifyIcon Tray;
        static System.Windows.Forms.Timer Tick;
        static bool AutoMode; // запущен из приложения — выключается сам, когда приложение закрыто > 10 минут
        static bool Busy;
        static DateTime FoldersAt = DateTime.MinValue;
        static string LastErr = "";
        static string Account = "";
        static bool OutlookOk;
        static EventWaitHandle StopEvent;

        class Settings
        {
            public string Dir { get; set; }
            public List<string> Seen { get; set; } = new List<string>();
            public Dictionary<string, string> FolderAdded { get; set; } = new Dictionary<string, string>();
            public Dictionary<string, string> Pending { get; set; } = new Dictionary<string, string>(); // job id → когда открыто
            public bool Welcomed { get; set; }
        }
        class Config { public List<string> folders { get; set; } = new List<string>(); public string category { get; set; } = "Мои карточки"; public bool flag { get; set; } public bool inboxAll { get; set; } }

        [STAThread]
        static void Main(string[] args)
        {
            string arg = args.Length > 0 ? args[0].Trim().ToLowerInvariant() : "";
            bool created;
            StopEvent = new EventWaitHandle(false, EventResetMode.ManualReset, "MoiKartochkiBridgeStop", out created);
            if (arg.StartsWith("mcbridge:") && arg.Contains("stop")) { StopEvent.Set(); return; }
            bool first;
            using (var mx = new Mutex(true, "MoiKartochkiBridgeOne", out first))
            {
                if (!first) return; // уже работает
                StopEvent.Reset();
                AutoMode = arg.StartsWith("mcbridge:");
                Application.EnableVisualStyles();
                Directory.CreateDirectory(AppDir);
                Load();
                RegisterProtocol();
                EnsureDir();
                MakeTray();
                Tick = new System.Windows.Forms.Timer { Interval = 30000 };
                Tick.Tick += (s, e) => Work(false);
                Tick.Start();
                Work(true);
                Application.Run();
                Tray.Visible = false;
            }
        }

        // ── настройки ──
        static void Load()
        {
            try { S = File.Exists(SettingsPath) ? Json.Deserialize<Settings>(File.ReadAllText(SettingsPath, Encoding.UTF8)) : new Settings(); } catch { S = new Settings(); }
            if (S == null) S = new Settings();
            if (S.Seen == null) S.Seen = new List<string>();
            if (S.FolderAdded == null) S.FolderAdded = new Dictionary<string, string>();
            if (S.Pending == null) S.Pending = new Dictionary<string, string>();
        }
        static void Save()
        {
            if (S.Seen.Count > 5000) S.Seen = S.Seen.Skip(S.Seen.Count - 5000).ToList();
            try { File.WriteAllText(SettingsPath, Json.Serialize(S), Encoding.UTF8); } catch { }
        }
        static void RegisterProtocol()
        {
            try
            {
                string exe = Application.ExecutablePath;
                using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Classes\mcbridge"))
                {
                    k.SetValue("", "URL:Мост Outlook — Мои карточки");
                    k.SetValue("URL Protocol", "");
                    using (var c = k.CreateSubKey(@"shell\open\command")) c.SetValue("", "\"" + exe + "\" \"%1\"");
                }
            }
            catch { }
        }
        static void EnsureDir()
        {
            if (string.IsNullOrEmpty(S.Dir))
                S.Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Мои карточки — почта"); // не «Документы»: их часто синхронизирует OneDrive
            try { Directory.CreateDirectory(S.Dir); } catch { }
            Save();
            if (!S.Welcomed)
            {
                S.Welcomed = true; Save();
                MessageBox.Show("Мост Outlook запущен.\n\nПапка обмена с приложением:\n" + S.Dir +
                    "\n\nВ приложении «Мои карточки» → ✉️ Почта → ⚙ → «📂 Папка для писем» выберите ИМЕННО эту папку.\n" +
                    "Сейчас она откроется в Проводнике.\n\nЗначок моста — у часов (✉). Правая кнопка — меню.",
                    "Мои карточки — Мост Outlook", MessageBoxButtons.OK, MessageBoxIcon.Information);
                OpenDir();
            }
        }
        static string Sub(string name) { string p = Path.Combine(S.Dir, name); Directory.CreateDirectory(p); return p; }
        static void OpenDir() { try { System.Diagnostics.Process.Start("explorer.exe", "\"" + S.Dir + "\""); } catch { } }

        // ── значок у часов ──
        static Icon MakeIcon()
        {
            var b = new Bitmap(32, 32);
            using (var g = Graphics.FromImage(b))
            {
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                using (var br = new SolidBrush(Color.FromArgb(232, 197, 106))) g.FillRectangle(br, 2, 7, 28, 19);
                using (var p = new Pen(Color.FromArgb(40, 36, 30), 2.2f)) { g.DrawRectangle(p, 2, 7, 28, 19); g.DrawLines(p, new[] { new Point(2, 7), new Point(16, 18), new Point(30, 7) }); }
            }
            return Icon.FromHandle(b.GetHicon());
        }
        static void MakeTray()
        {
            Tray = new NotifyIcon { Icon = MakeIcon(), Visible = true, Text = "Мост Outlook — Мои карточки" };
            var m = new ContextMenuStrip();
            var st = new ToolStripMenuItem("Мост Outlook " + Ver) { Enabled = false };
            m.Items.Add(st);
            m.Items.Add(new ToolStripSeparator());
            m.Items.Add("Проверить сейчас", null, (s, e) => Work(true));
            m.Items.Add("Открыть папку обмена", null, (s, e) => OpenDir());
            m.Items.Add("Сменить папку обмена…", null, (s, e) => ChangeDir());
            m.Items.Add(new ToolStripSeparator());
            m.Items.Add("Выключить мост", null, (s, e) => Quit());
            m.Opening += (s, e) => { st.Text = "Мост Outlook " + Ver + " — " + (OutlookOk ? "Outlook: " + Account : "Outlook закрыт") + (LastErr != "" ? " · ошибка" : ""); };
            Tray.ContextMenuStrip = m;
            Tray.DoubleClick += (s, e) => OpenDir();
        }
        static void ChangeDir()
        {
            using (var d = new FolderBrowserDialog { Description = "Папка обмена (та же, что в приложении «📂 Папка для писем»)", SelectedPath = S.Dir })
                if (d.ShowDialog() == DialogResult.OK)
                {
                    if (d.SelectedPath.IndexOf("OneDrive", StringComparison.OrdinalIgnoreCase) >= 0 &&
                        MessageBox.Show("Эта папка внутри OneDrive — письма будут копироваться в облако.\nВсё равно выбрать её?", "Мост Outlook", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
                    S.Dir = d.SelectedPath; Save(); Work(true);
                    MessageBox.Show("Папка обмена теперь:\n" + S.Dir + "\n\nВ приложении: ✉️ Почта → ⚙ → «📂 Папка для писем» → «Другая папка» → выберите эту же папку.", "Мост Outlook", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    OpenDir();
                }
        }
        static void Quit() { try { WriteStatus(false); } catch { } Tray.Visible = false; Application.Exit(); }

        // ── главный цикл (каждые 15 секунд) ──
        static void Work(bool manual)
        {
            if (Busy) return; Busy = true;
            try
            {
                if (StopEvent.WaitOne(0)) { Quit(); return; }
                string stop = Path.Combine(S.Dir, "cmd-stop");
                if (File.Exists(stop)) { try { File.Delete(stop); } catch { } Quit(); return; }
                if (AutoMode) // приложение закрыто дольше 10 минут — выключаемся
                {
                    string alive = Path.Combine(S.Dir, "app-alive.json");
                    if (File.Exists(alive) && (DateTime.UtcNow - File.GetLastWriteTimeUtc(alive)).TotalMinutes > 10) { Quit(); return; }
                }
                MoveLoaded();
                bool jobs = NeedOutlook(Path.Combine(S.Dir, "На отправку"));
                dynamic ol = GetOutlook(jobs); // для отправки Outlook открываем сами; для приёма и «sync» — только если уже открыт
                OutlookOk = ol != null;
                if (ol != null)
                {
                    dynamic ns = ol.GetNamespace("MAPI");
                    try { Account = ns.Accounts.Count > 0 ? (string)ns.Accounts[1].SmtpAddress : ""; } catch { }
                    var cfg = ReadConfig();
                    if (manual || File.Exists(Path.Combine(S.Dir, "cmd-folders")) || (DateTime.Now - FoldersAt).TotalMinutes > 30) { WriteFolders(ns); try { File.Delete(Path.Combine(S.Dir, "cmd-folders")); } catch { } }
                    Intake(ns, cfg);
                    Jobs(ol, ns);
                    SentCheck(ns);
                    LastErr = "";
                }
            }
            catch (Exception ex) { LastErr = ex.Message; Log("Ошибка: " + ex.Message); }
            finally { try { WriteStatus(true); } catch { } Busy = false; }
        }
        // письма, которые приложение уже загрузило (app-loaded.json), переносим в «Загружено»:
        // браузер при переносе .msg каждый раз спрашивает «файл может быть опасен», а программе это не нужно
        static void MoveLoaded()
        {
            try
            {
                string p = Path.Combine(S.Dir, "app-loaded.json"); if (!File.Exists(p)) return;
                var o = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(p, Encoding.UTF8)); if (o == null || !o.ContainsKey("files")) return;
                var arr = o["files"] as System.Collections.IEnumerable; if (arr == null || o["files"] is string) return;
                string done = Path.Combine(S.Dir, "Загружено"); int n = 0;
                foreach (var x in arr)
                {
                    string name = Path.GetFileName(Convert.ToString(x) ?? ""); if (string.IsNullOrEmpty(name)) continue;
                    string src = Path.Combine(S.Dir, name); if (!File.Exists(src)) continue;
                    Directory.CreateDirectory(done);
                    string dst = Path.Combine(done, name);
                    for (int k = 2; File.Exists(dst) && k < 500; k++) dst = Path.Combine(done, Path.GetFileNameWithoutExtension(name) + " (" + k + ")" + Path.GetExtension(name));
                    try { File.Move(src, dst); n++; } catch (Exception ex) { Log("Перенос в «Загружено»: " + ex.Message); }
                }
                if (n > 0) Log("Перенесено в «Загружено»: " + n);
            }
            catch (Exception ex) { Log("app-loaded.json: " + ex.Message); }
        }
        static dynamic GetOutlook(bool start)
        {
            try { return Marshal.GetActiveObject("Outlook.Application"); } catch { }
            if (!start) return null;
            try
            {
                dynamic ol = Activator.CreateInstance(Type.GetTypeFromProgID("Outlook.Application"));
                try { dynamic ns = ol.GetNamespace("MAPI"); if (ol.Explorers.Count == 0) ns.GetDefaultFolder(6).Display(); } catch { }
                return ol;
            }
            catch (Exception ex) { LastErr = "Outlook не открывается: " + ex.Message; return null; }
        }
        static Config ReadConfig()
        {
            try { string p = Path.Combine(S.Dir, "bridge-config.json"); if (File.Exists(p)) { var c = Json.Deserialize<Config>(File.ReadAllText(p, Encoding.UTF8)); if (c != null) { if (c.folders == null) c.folders = new List<string>(); if (string.IsNullOrWhiteSpace(c.category)) c.category = "Мои карточки"; return c; } } } catch { }
            return new Config();
        }
        static void WriteStatus(bool running)
        {
            var o = new Dictionary<string, object> { { "app", "mc-bridge" }, { "ver", Ver }, { "running", running }, { "outlook", OutlookOk }, { "account", Account }, { "auto", AutoMode }, { "err", LastErr }, { "ts", (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalMilliseconds } };
            WriteJson(Path.Combine(S.Dir, "bridge.json"), o);
        }
        static void WriteJson(string path, object o)
        {
            string tmp = path + ".tmp";
            File.WriteAllText(tmp, Json.Serialize(o), new UTF8Encoding(false));
            if (File.Exists(path)) File.Delete(path);
            File.Move(tmp, path);
        }
        static void Log(string t) { try { File.AppendAllText(Path.Combine(AppDir, "log.txt"), DateTime.Now.ToString("dd.MM HH:mm:ss ") + t + "\r\n", Encoding.UTF8); } catch { } }

        // ── список папок Outlook для выбора в приложении ──
        static void WriteFolders(dynamic ns)
        {
            var list = new List<string>();
            try { dynamic inbox = ns.GetDefaultFolder(6); Walk(inbox.Parent, list, 0); } catch (Exception ex) { Log("Папки: " + ex.Message); }
            WriteJson(Path.Combine(S.Dir, "outlook-folders.json"), new Dictionary<string, object> { { "account", Account }, { "inbox", InboxPath(ns) }, { "folders", list }, { "ts", DateTime.UtcNow.ToString("o") } });
            FoldersAt = DateTime.Now;
        }
        static void Walk(dynamic f, List<string> list, int depth)
        {
            if (depth > 6 || list.Count > 800) return;
            foreach (dynamic c in f.Folders)
            {
                try { if ((int)c.DefaultItemType == 0) list.Add((string)c.FolderPath); } catch { }
                try { Walk(c, list, depth + 1); } catch { }
            }
        }
        static string InboxPath(dynamic ns) { try { return (string)ns.GetDefaultFolder(6).FolderPath; } catch { return ""; } }
        static dynamic FolderByPath(dynamic ns, string path)
        {
            try
            {
                var parts = path.TrimStart(new[] { '\\' }).Split(new[] { '\\' });
                dynamic f = null;
                foreach (dynamic st in ns.Folders) if ((string)st.Name == parts[0]) { f = st; break; }
                for (int i = 1; f != null && i < parts.Length; i++) { dynamic nx = null; foreach (dynamic c in f.Folders) if ((string)c.Name == parts[i]) { nx = c; break; } f = nx; }
                return f;
            }
            catch { return null; }
        }

        // ── приём: категория / флажок / новые письма выбранных папок → .msg в папку обмена ──
        static void Intake(dynamic ns, Config cfg)
        {
            string inbox = InboxPath(ns);
            var paths = new List<string> { inbox };
            foreach (var p in cfg.folders) if (!string.IsNullOrEmpty(p) && !paths.Contains(p)) paths.Add(p);
            foreach (var p in cfg.folders) if (!S.FolderAdded.ContainsKey(p)) { S.FolderAdded[p] = DateTime.Now.ToString("o"); Save(); }
            int n = 0;
            foreach (var path in paths)
            {
                dynamic f = path == inbox ? ns.GetDefaultFolder(6) : FolderByPath(ns, path);
                if (f == null) continue;
                bool all = path == inbox && cfg.inboxAll; // «Входящие» целиком — и уже лежащие письма, и новые
                bool selected = all || cfg.folders.Contains(path);
                DateTime since = DateTime.MaxValue;
                if (all) since = DateTime.MinValue;
                else if (selected && S.FolderAdded.ContainsKey(path)) DateTime.TryParse(S.FolderAdded[path], null, System.Globalization.DateTimeStyles.RoundtripKind, out since);
                // 1) категория «Мои карточки» и (если включено) флажок — поиском Outlook по всей папке
                var queries = new List<string> { "@SQL=\"urn:schemas-microsoft-com:office:office#Keywords\" = '" + cfg.category.Replace("'", "''") + "'" };
                if (cfg.flag) queries.Add("@SQL=\"http://schemas.microsoft.com/mapi/proptag/0x10900003\" = 2");
                foreach (var q in queries)
                {
                    dynamic hits = null;
                    try { hits = f.Items.Restrict(q); } catch (Exception ex) { Log("Поиск в папке: " + ex.Message); }
                    if (hits == null) continue;
                    int k = 0;
                    foreach (dynamic it in hits) { if (++k > 200) break; n += Take(it); }
                }
                // 2) новые письма выбранных папок — с момента, когда папку выбрали
                if (selected)
                {
                    dynamic items = f.Items; items.Sort("[ReceivedTime]", true);
                    int k = 0;
                    foreach (dynamic it in items)
                    {
                        if (++k > (all ? 500 : 100)) break;
                        try { if ((int)it.Class == 43 && ((DateTime)it.ReceivedTime).ToUniversalTime() < since.ToUniversalTime()) break; } catch { }
                        n += Take(it);
                    }
                }
            }
            if (n > 0) { Save(); Log("Передано в приложение писем: " + n); }
        }
        static int Take(dynamic it)
        {
            try
            {
                if ((int)it.Class != 43) return 0; // только письма
                string id = (string)it.EntryID;
                if (S.Seen.Contains(id)) return 0;
                Export(it); S.Seen.Add(id); return 1;
            }
            catch (Exception ex) { Log("Приём: " + ex.Message); return 0; }
        }
        static string Safe(string s, int max)
        {
            s = s ?? ""; foreach (var c in Path.GetInvalidFileNameChars()) s = s.Replace(c, ' ');
            s = s.Trim(); if (s.Length > max) s = s.Substring(0, max).Trim();
            return s == "" ? "письмо" : s;
        }
        static void Export(dynamic it)
        {
            DateTime d = DateTime.Now; try { d = (DateTime)it.ReceivedTime; } catch { }
            string name = d.ToString("yyyyMMdd-HHmmss") + " " + Safe((string)it.Subject, 60) + ".msg";
            string fin = Path.Combine(S.Dir, name);
            for (int i = 2; File.Exists(fin); i++) fin = Path.Combine(S.Dir, Path.GetFileNameWithoutExtension(name) + " (" + i + ").msg");
            string tmp = Path.Combine(Sub(".tmp"), Guid.NewGuid().ToString("N") + ".part");
            it.SaveAs(tmp, 9); // 9 = .msg в Unicode (3 — старый формат, иврит в кодировке windows-1255)
            File.Move(tmp, fin);
        }

        // ── отправка: задания приложения → окно письма Outlook ──
        class Person { public string name { get; set; } public string address { get; set; } }
        class Job { public string id { get; set; } public string kind { get; set; } public string orig { get; set; } public List<Person> to { get; set; } public List<Person> cc { get; set; } public List<Person> bcc { get; set; } public string defer { get; set; } public string subject { get; set; } public string text { get; set; } public List<string> files { get; set; } public string mid { get; set; } public Dictionary<string, object> ops { get; set; } }
        static void Jobs(dynamic ol, dynamic ns)
        {
            string dir = Path.Combine(S.Dir, "На отправку");
            if (!Directory.Exists(dir)) return;
            // по времени файла: несколько «sync» для одного письма выполняются в том порядке, в каком их записало приложение
            foreach (var jf in Directory.GetFiles(dir, "*.json").OrderBy(f => File.GetLastWriteTimeUtc(f)).ThenBy(f => f, StringComparer.Ordinal))
            {
                Job j = null;
                try { j = Json.Deserialize<Job>(File.ReadAllText(jf, Encoding.UTF8)); } catch (Exception ex) { Log("Задание не читается: " + ex.Message); }
                string done = Sub(Path.Combine("На отправку", "_готово"));
                try
                {
                    if (j == null || string.IsNullOrEmpty(j.id)) throw new Exception("пустое задание");
                    if (string.Equals(j.kind, "sync", StringComparison.OrdinalIgnoreCase))
                    {
                        string err = SyncMail(ns, j);
                        if (err == null) Report(j.id, "synced", j.mid, null);
                        else if (err.StartsWith("!", StringComparison.Ordinal)) Report(j.id, "error", j.mid ?? "", err.Substring(1));
                        else Report(j.id, "synced", j.mid, err); // часть действий не удалась — перечислены в error
                    }
                    else
                    {
                        OpenMail(ol, ns, j, Path.Combine(dir, j.id));
                        S.Pending[j.id] = DateTime.Now.ToString("o"); Save();
                        Report(j.id, "opened", null, null);
                    }
                }
                catch (Exception ex) { Log("Задание: " + ex.Message); if (j != null && !string.IsNullOrEmpty(j.id)) { try { Report(j.id, "error", null, ex.Message); } catch { } } }
                try { string to = Path.Combine(done, Path.GetFileName(jf)); if (File.Exists(to)) File.Delete(to); File.Move(jf, to); } catch { try { File.Delete(jf); } catch { } }
            }
        }
        static dynamic FindByMsgId(dynamic ns, string mid)
        {
            if (string.IsNullOrEmpty(mid)) return null;
            mid = mid.Trim();
            var hit0 = FindByMsgId1(ns, mid);
            if (hit0 == null && !mid.StartsWith("<", StringComparison.Ordinal)) hit0 = FindByMsgId1(ns, "<" + mid + ">"); // Message-ID в Outlook хранится с <>
            return hit0;
        }
        static dynamic FindByMsgId1(dynamic ns, string mid)
        {
            string q = "@SQL=\"http://schemas.microsoft.com/mapi/proptag/0x1035001F\" = '" + mid.Replace("'", "''") + "'";
            var folders = new List<dynamic>();
            try { folders.Add(ns.GetDefaultFolder(6)); } catch { }
            try { dynamic dn = DoneFolder(ns, false); if (dn != null) folders.Add(dn); } catch { }
            try { folders.Add(ns.GetDefaultFolder(5)); } catch { }
            var cfg = ReadConfig();
            foreach (var p in cfg.folders) { var f = FolderByPath(ns, p); if (f != null) folders.Add(f); }
            foreach (var f in folders)
            {
                try { dynamic r = f.Items.Restrict(q); if (r.Count > 0) return r[1]; } catch { }
            }
            // всё дерево ящика (медленнее)
            try { dynamic root = ns.GetDefaultFolder(6).Parent; var hit = Deep(root, q, 0); if (hit != null) return hit; } catch { }
            return null;
        }
        static dynamic Deep(dynamic f, string q, int depth)
        {
            if (depth > 6) return null;
            foreach (dynamic c in f.Folders)
            {
                try { if ((int)c.DefaultItemType == 0) { dynamic r = c.Items.Restrict(q); if (r.Count > 0) return r[1]; } } catch { }
                try { var h = Deep(c, q, depth + 1); if (h != null) return h; } catch { }
            }
            return null;
        }
        // ── обратная связь (1.3): задание "sync" — что человек сделал с письмом в приложении → в Outlook ──
        static readonly string[] AppCats = { "Сегодня", "Позже", "Жду ответа", "Завершено" };
        static readonly int[] AppCatColors = { 4, 8, 2, 5 }; // OlCategoryColor: Yellow=4, Blue=8, Orange=2, Green=5
        const string DoneName = "Завершено";

        // Outlook запускаем сами, только если есть задания на письма; «sync» ждут, пока Outlook откроют
        static bool NeedOutlook(string dir)
        {
            try
            {
                if (!Directory.Exists(dir)) return false;
                foreach (var jf in Directory.GetFiles(dir, "*.json"))
                {
                    try { var j = Json.Deserialize<Job>(File.ReadAllText(jf, Encoding.UTF8)); if (j == null || !string.Equals(j.kind, "sync", StringComparison.OrdinalIgnoreCase)) return true; }
                    catch { return true; } // нечитаемое — пусть обработает Jobs(), как раньше
                }
            }
            catch { }
            return false;
        }
        // папка «Завершено» рядом с «Входящими» (тот же родитель); create — создать, если нет
        static dynamic DoneFolder(dynamic ns, bool create)
        {
            dynamic root = ns.GetDefaultFolder(6).Parent;
            foreach (dynamic c in root.Folders) { try { if ((string)c.Name == DoneName) return c; } catch { } }
            if (!create) return null;
            Log("Создаю папку «" + DoneName + "» рядом с «Входящими»");
            return root.Folders.Add(DoneName);
        }
        static bool SameFolder(dynamic a, dynamic b)
        {
            try { return a != null && b != null && (string)a.EntryID == (string)b.EntryID && (string)a.StoreID == (string)b.StoreID; } catch { return false; }
        }
        static string OpStr(Dictionary<string, object> ops, string key)
        {
            object v; if (ops == null || !ops.TryGetValue(key, out v) || v == null) return null;
            return Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture);
        }
        static void EnsureCategory(dynamic ns, string name)
        {
            try
            {
                dynamic cats = ns.Categories;
                foreach (dynamic c in cats) { try { if (string.Equals((string)c.Name, name, StringComparison.OrdinalIgnoreCase)) return; } catch { } }
                int color = AppCatColors[Array.IndexOf(AppCats, name)];
                cats.Add(name, color);
                Log("Добавлена категория Outlook «" + name + "»");
            }
            catch (Exception ex) { Log("Категория «" + name + "» в списке Outlook: " + ex.Message); }
        }
        // Categories — строка через «,» или «;» (зависит от разделителя списков Windows); чужие категории не трогаем
        static string SetAppCategory(string current, string cat)
        {
            var list = new List<string>();
            foreach (var x in (current ?? "").Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries))
            {
                string t = x.Trim();
                if (t == "" || AppCats.Contains(t, StringComparer.OrdinalIgnoreCase) || list.Contains(t, StringComparer.OrdinalIgnoreCase)) continue;
                list.Add(t);
            }
            if (!string.IsNullOrEmpty(cat)) list.Add(cat);
            return string.Join(", ", list.ToArray());
        }
        // null — всё сделано; "!текст" — ничего не сделано; "текст" — часть действий не удалась
        static string SyncMail(dynamic ns, Job j)
        {
            if (string.IsNullOrWhiteSpace(j.mid)) return "!нет mid";
            dynamic it = FindByMsgId(ns, j.mid);
            if (it == null) { Log("Sync: письмо не найдено: " + j.mid); return "!письмо не найдено в Outlook"; }
            var ops = j.ops ?? new Dictionary<string, object>();
            var fails = new List<string>();
            bool changed = false;

            // прочитано / непрочитано
            string read = OpStr(ops, "read");
            if (read != null)
            {
                try
                {
                    bool r = string.Equals(read, "true", StringComparison.OrdinalIgnoreCase);
                    if ((bool)it.UnRead == r) { it.UnRead = !r; changed = true; }
                }
                catch (Exception ex) { fails.Add("read: " + ex.Message); }
            }
            // категория приложения (одна из четырёх; "" — снять)
            string cat = OpStr(ops, "cat");
            if (cat != null)
            {
                try
                {
                    cat = cat.Trim();
                    int ci = Array.FindIndex(AppCats, x => string.Equals(x, cat, StringComparison.OrdinalIgnoreCase));
                    if (cat != "" && ci < 0) throw new Exception("неизвестная категория «" + cat + "»");
                    if (ci >= 0) { cat = AppCats[ci]; EnsureCategory(ns, cat); }
                    string cur = ""; try { cur = (string)it.Categories ?? ""; } catch { }
                    string nw = SetAppCategory(cur, cat);
                    if (nw != cur) { it.Categories = nw; changed = true; }
                }
                catch (Exception ex) { fails.Add("cat: " + ex.Message); }
            }
            // флажок: дата ISO → срок; "done" → выполнено; "clear" → снять
            string flag = OpStr(ops, "flag");
            if (!string.IsNullOrEmpty(flag))
            {
                flag = flag.Trim();
                try
                {
                    if (flag.Equals("clear", StringComparison.OrdinalIgnoreCase)) { it.ClearTaskFlag(); changed = true; }
                    else if (flag.Equals("done", StringComparison.OrdinalIgnoreCase))
                    {
                        try { it.MarkAsTask(5); } // olMarkComplete
                        catch { it.FlagStatus = 1; } // olFlagComplete (старый способ)
                        changed = true;
                    }
                    else
                    {
                        DateTime dt;
                        if (!DateTime.TryParse(flag, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.RoundtripKind, out dt)) throw new Exception("непонятная дата «" + flag + "»");
                        DateTime day = (dt.Kind == DateTimeKind.Utc ? dt.ToLocalTime() : dt).Date; // у флажка Outlook только дата
                        it.MarkAsTask(4); // olMarkNoDate — флажок без срока, срок ставим сами
                        try { it.TaskStartDate = day; it.TaskDueDate = day; }
                        catch { it.TaskDueDate = day; it.TaskStartDate = day; } // порядок важен, если старый срок был раньше/позже
                        try { it.ReminderSet = false; } catch { }
                        changed = true;
                    }
                }
                catch (Exception ex) { fails.Add("flag: " + ex.Message); }
            }
            if (changed)
            {
                try { it.Save(); } catch (Exception ex) { fails.Add("save: " + ex.Message); }
            }
            // перенос: "done" → «Завершено» рядом с «Входящими»; "inbox" → обратно во «Входящие» (только из «Завершено»)
            string move = OpStr(ops, "move");
            if (!string.IsNullOrEmpty(move))
            {
                try
                {
                    move = move.Trim().ToLowerInvariant();
                    dynamic parent = it.Parent;
                    if (move == "done")
                    {
                        dynamic dn = DoneFolder(ns, true);
                        if (!SameFolder(parent, dn)) it = it.Move(dn);
                    }
                    else if (move == "inbox")
                    {
                        dynamic dn = DoneFolder(ns, false);
                        if (dn != null && SameFolder(parent, dn)) it = it.Move(ns.GetDefaultFolder(6));
                    }
                    else throw new Exception("неизвестное значение «" + move + "»");
                    // после переноса EntryID может смениться — помечаем как уже переданное, иначе приём выгрузит письмо повторно
                    try { string nid = (string)it.EntryID; if (!S.Seen.Contains(nid)) { S.Seen.Add(nid); Save(); } } catch { }
                }
                catch (Exception ex) { fails.Add("move: " + ex.Message); }
            }
            if (fails.Count == 0) return null;
            string msg = string.Join("; ", fails.ToArray());
            Log("Sync " + j.id + ": " + msg);
            return msg;
        }
        static string Html(string t)
        {
            var sb = new StringBuilder();
            foreach (var line in (t ?? "").Replace("\r", "").Split(new[] { '\n' })) sb.Append(System.Net.WebUtility.HtmlEncode(line)).Append("<br>");
            return "<div dir=\"auto\" style=\"font-family:Arial,sans-serif;font-size:11pt\">" + sb + "</div>";
        }
        static void OpenMail(dynamic ol, dynamic ns, Job j, string filesDir)
        {
            string kind = (j.kind ?? "new").ToLowerInvariant();
            dynamic orig = (kind == "reply" || kind == "replyall" || kind == "forward") ? FindByMsgId(ns, j.orig) : null;
            dynamic m;
            if (kind == "reply" && orig != null) m = orig.Reply();
            else if (kind == "replyall" && orig != null) m = orig.ReplyAll();
            else if (kind == "forward" && orig != null) m = orig.Forward();
            else m = ol.CreateItem(0);
            bool fresh = orig == null || kind == "new" || kind == "forwardpart";
            if (fresh && !string.IsNullOrEmpty(j.subject)) m.Subject = j.subject;
            if (fresh || kind == "forward")
                foreach (var p in j.to ?? new List<Person>()) if (!string.IsNullOrEmpty(p.address)) { dynamic r = m.Recipients.Add(p.address); r.Type = 1; }
            foreach (var p in j.cc ?? new List<Person>()) if (!string.IsNullOrEmpty(p.address)) { dynamic r = m.Recipients.Add(p.address); r.Type = 2; }
            foreach (var p in j.bcc ?? new List<Person>()) if (!string.IsNullOrEmpty(p.address)) { dynamic r = m.Recipients.Add(p.address); r.Type = 3; } // скрытая копия
            if (!string.IsNullOrEmpty(j.defer)) // «Отправить позже»: Outlook держит письмо в «Исходящих» до этого времени
            {
                DateTime dt; if (DateTime.TryParse(j.defer, null, System.Globalization.DateTimeStyles.RoundtripKind, out dt)) { try { m.DeferredDeliveryTime = dt.ToLocalTime(); } catch (Exception ex) { Log("Отправить позже: " + ex.Message); } }
            }
            try { m.Recipients.ResolveAll(); } catch { }
            if (j.files != null && Directory.Exists(filesDir))
                foreach (var fn in j.files) { string fp = Path.Combine(filesDir, Path.GetFileName(fn)); if (File.Exists(fp)) m.Attachments.Add(fp); }
            try { dynamic up = m.UserProperties.Add("McJob", 1); up.Value = j.id; } catch (Exception ex) { Log("Метка задания: " + ex.Message); }
            m.Display(false); // подпись Outlook добавляется здесь
            if (!string.IsNullOrEmpty(j.text))
            {
                try
                {
                    string h = (string)m.HTMLBody ?? "";
                    int b = h.IndexOf("<body", StringComparison.OrdinalIgnoreCase);
                    int gt = b >= 0 ? h.IndexOf('>', b) : -1;
                    m.HTMLBody = gt >= 0 ? h.Substring(0, gt + 1) + Html(j.text) + "<br>" + h.Substring(gt + 1) : Html(j.text) + h;
                }
                catch { try { m.Body = j.text + "\r\n\r\n" + (string)m.Body; } catch { } }
            }
            if (orig == null && kind != "new" && kind != "forwardpart" && !string.IsNullOrEmpty(j.orig)) Log("Исходное письмо не найдено в Outlook: " + j.orig);
        }
        // ── отправлено? смотрим «Отправленные» по метке McJob ──
        static void SentCheck(dynamic ns)
        {
            if (S.Pending.Count == 0) return;
            foreach (var k in S.Pending.Keys.ToList()) { DateTime t; if (DateTime.TryParse(S.Pending[k], out t) && (DateTime.Now - t).TotalDays > 14) S.Pending.Remove(k); }
            dynamic items = ns.GetDefaultFolder(5).Items; items.Sort("[SentOn]", true);
            int n = 0;
            foreach (dynamic it in items)
            {
                if (++n > 60) break;
                try
                {
                    dynamic up = it.UserProperties.Find("McJob");
                    if (up == null) continue;
                    string id = (string)up.Value;
                    if (!S.Pending.ContainsKey(id)) continue;
                    string mid = null; try { mid = (string)it.PropertyAccessor.GetProperty("http://schemas.microsoft.com/mapi/proptag/0x1035001F"); } catch { }
                    DateTime sent = DateTime.Now; try { sent = (DateTime)it.SentOn; } catch { }
                    Report(id, "sent", mid, null, sent);
                    S.Pending.Remove(id); Save();
                }
                catch { }
            }
        }
        static void Report(string id, string state, string mid, string err, DateTime? at = null)
        {
            var o = new Dictionary<string, object> { { "id", id }, { "state", state }, { "at", (at ?? DateTime.Now).ToUniversalTime().ToString("o") } };
            if (mid != null) o["messageId"] = mid;
            if (err != null) o["error"] = err;
            WriteJson(Path.Combine(Sub("Отчёты"), Safe(id, 80) + "-" + state + ".json"), o);
        }
    }
}
