// Every phrase in the app, English then Arabic, so neither can be forgotten.
export const words = {
  // Shared
  save: ["Save", "حفظ"], saved: ["Saved", "تم الحفظ"], cancel: ["Cancel", "إلغاء"], close: ["Close", "إغلاق"],
  delete: ["Delete", "حذف"], deleted: ["Deleted", "تم الحذف"], edit: ["Edit", "تعديل"], add: ["Add", "إضافة"],
  remove: ["Remove", "إزالة"], back: ["Back", "رجوع"], copy: ["Copy", "نسخ"], copied: ["Copied", "تم النسخ"],
  date: ["Date", "التاريخ"], note: ["Note (optional)", "ملاحظة (اختياري)"], loading: ["Loading", "جارٍ التحميل"], total: ["Total", "المجموع"],
  try_again: ["Try again", "حاول مرة أخرى"], more: ["More", "المزيد"], signout: ["Sign out", "تسجيل الخروج"], show_more: ["Show older", "عرض الأقدم"],
  kg: ["kg", "كغ"], piece: ["pcs", "قطعة"], pieces: ["pcs", "قطع"], unit_kg: ["Kilograms", "كيلوغرام"], unit_piece: ["Pieces", "قطع"],
  breakfast: ["Breakfast", "الفطور"], lunch: ["Lunch", "الغداء"], dinner: ["Dinner", "العشاء"], meal: ["Meal", "الوجبة"],
  today: ["Today", "اليوم"], yesterday: ["Yesterday", "أمس"], by: ["Added by {name}", "أضافه {name}"], by_dish: ["Added by {name}", "أضافها {name}"],
  offline: ["No internet connection. Entries can't be saved until it returns.", "لا يوجد اتصال بالإنترنت. لا يمكن حفظ الإدخالات حتى يعود الاتصال."],
  other_language: ["العربية", "English"],
  show_password: ["Show password", "إظهار كلمة المرور"], hide_password: ["Hide password", "إخفاء كلمة المرور"],
  confirm_delete: ["Delete this entry?", "حذف هذا الإدخال؟"], confirm_delete_text: ["This can't be undone. The history keeps a record of it.", "لا يمكن التراجع عن ذلك. سيبقى مسجلاً في السجل."],

  // First page
  land_title: ["Know what came in, what was cooked and what is left", "اعرف ما دخل المخزن وما طُبخ وما تبقّى"],
  land_text: ["AxialKitchen keeps a company kitchen's stock, meals and headcount in one place. The storage keeper and the chef each enter their part. The manager sees all of it.", "يجمع أكسيال كيتشن مخزون مطبخ الشركة ووجباته وعدد الأشخاص في مكان واحد. يُدخل أمين المخزن والطاهي كلٌّ ما يخصه، ويرى المدير كل شيء."],
  land_received: ["Received", "وارد"], land_used: ["Used", "مصروف"], land_left: ["Left", "متبقٍّ"],
  land_rice: ["Basmati rice", "أرز بسمتي"], land_chicken: ["Chicken", "دجاج"], land_oil: ["Cooking oil", "زيت طبخ"], land_tomato: ["Tomatoes", "طماطم"],
  price_title: ["Price", "السعر"], price_month: ["a month", "شهرياً"], price_year: ["a year", "سنوياً"],
  price_monthly: ["Monthly", "شهري"], price_yearly: ["Yearly", "سنوي"],
  price_save: ["Saves {amount} compared with paying monthly", "توفير {amount} مقارنةً بالدفع الشهري"],
  price_includes: ["Both include every feature, one manager and up to 10 more users, on PC and Android.", "يشمل الاشتراكان جميع المزايا ومديراً واحداً وحتى 10 مستخدمين آخرين، على الحاسوب وأندرويد."],
  how_title: ["How to start", "كيف تبدأ"],
  how_1: ["Contact us and pay for a month or a year.", "تواصل معنا وادفع اشتراك شهر أو سنة."],
  how_2: ["We send you a code.", "نرسل إليك رمز التفعيل."],
  how_3: ["Enter the code here and open your company's account.", "أدخل الرمز هنا وافتح حساب شركتك."],
  enter_code: ["Enter your code", "أدخل رمز التفعيل"], signin: ["Sign in", "تسجيل الدخول"], contact_us: ["Contact us", "تواصل معنا"],
  whatsapp: ["WhatsApp", "واتساب"], call: ["Call", "اتصال"], email: ["Email", "البريد الإلكتروني"], owner_link: ["Owner sign in", "دخول المالك"],
  get_android: ["Download for Android", "تنزيل لأندرويد"], install_pc: ["Install on this computer", "تثبيت على هذا الحاسوب"],

  // Sign in and first code
  company_id: ["Company ID", "معرّف الشركة"], username: ["Username", "اسم المستخدم"], password: ["Password", "كلمة المرور"],
  signin_help: ["Your manager has your company ID and username.", "معرّف الشركة واسم المستخدم موجودان لدى المدير."],
  have_code: ["New company?", "شركة جديدة؟"],
  signin_renew: ["To renew, sign in first and enter the new code there.", "للتجديد سجّل الدخول أولاً ثم أدخل الرمز الجديد هناك."],
  start_renew: ["This opens a new company. To renew one you already have, sign in and enter the code there.", "هذا لفتح شركة جديدة. لتجديد شركة موجودة سجّل الدخول وأدخل الرمز هناك."],
  code: ["Code", "الرمز"], code_check: ["Continue", "متابعة"],
  code_help: ["It looks like ABCD-2345-EFGH-6789.", "يكون بهذا الشكل: ABCD-2345-EFGH-6789."],
  code_good: ["This code gives your company {days}.", "مدة الاشتراك بهذا الرمز: {days}."],
  new_company: ["Open your company's account", "افتح حساب شركتك"], company_name: ["Company name", "اسم الشركة"],
  company_id_help: ["Everyone types this to sign in. Small English letters, numbers and dashes.", "يكتبه الجميع عند الدخول. أحرف إنجليزية صغيرة وأرقام وشرطات."],
  iqd: ["IQD", "د.ع"], currency: ["Currency", "العملة"], dinars: ["Iraqi dinar (IQD)", "دينار عراقي (IQD)"], your_name: ["Your name", "اسمك"], open_account: ["Open account", "فتح الحساب"],
  username_help: ["At least 3 small English letters or numbers.", "3 أحرف إنجليزية صغيرة أو أرقام على الأقل."],
  password_help: ["At least 8 characters.", "8 أحرف على الأقل."],
  manager_note: ["You will be the manager. You can add the chef and the storage keeper afterwards.", "ستكون أنت المدير، ويمكنك إضافة الطاهي وأمين المخزن بعد ذلك."],

  // Locked and update screens
  expired_title: ["Your subscription has ended", "انتهى اشتراكك"],
  expired_text: ["Your data is safe. Contact us to renew and everything opens again as you left it.", "بياناتك محفوظة. تواصل معنا للتجديد وسيعود كل شيء كما تركته."],
  locked_title: ["This account is locked", "هذا الحساب مقفل"], locked_text: ["Your data is safe. Contact us to open it again.", "بياناتك محفوظة. تواصل معنا لإعادة فتحه."],
  renew_with_code: ["Renew with a code", "التجديد برمز"], renew: ["Renew", "تجديد"], renewed: ["Renewed until {date}", "تم التجديد حتى {date}"],
  ending_soon: ["Your subscription ends in {days}. Contact us to renew.", "ينتهي اشتراكك خلال {days}. تواصل معنا للتجديد."],
  no_access_title: ["This sign-in has no company", "هذا الحساب غير مرتبط بأي شركة"], no_access_text: ["Ask your manager to add you again.", "اطلب من المدير إضافتك مجدداً."],
  update_title: ["A new version is ready", "إصدار جديد جاهز"], update_text: ["Update to keep using AxialKitchen. It takes a few seconds. New entries and messages you were typing are kept.", "حدّث التطبيق لمتابعة استخدامه. يستغرق ذلك ثواني، ويبقى ما كنت تكتبه من إدخالات ورسائل جديدة."],
  update_now: ["Update now", "حدّث الآن"], apk_title: ["Install the new app", "ثبّت التطبيق الجديد"],
  apk_text: ["This version of the Android app is too old. Download the new one and open it to install. Your data stays.", "إصدار تطبيق أندرويد هذا قديم جداً. نزّل الإصدار الجديد وافتحه للتثبيت. بياناتك باقية."], apk_get: ["Download", "تنزيل"],

  // Tabs
  overview: ["Overview", "نظرة عامة"], received: ["Received", "الوارد"], used: ["Used", "المصروف"], available: ["Available", "المتوفر"],
  customers: ["Customers", "عدد الأشخاص"], users: ["Users", "المستخدمون"], history: ["History", "السجل"], settings: ["Settings", "الإعدادات"], help: ["Help", "المساعدة"],

  // Received
  add_delivery: ["Add delivery", "إضافة وارد"], edit_delivery: ["Edit delivery", "تعديل الوارد"], item: ["Item", "المادة"], item_hint: ["Rice, chicken, oil", "أرز، دجاج، زيت"],
  measured_in: ["Measured in", "وحدة القياس"], amount: ["Amount", "الكمية"], total_cost: ["Total cost", "التكلفة الكلية"], price_per_kg: ["Price per kg", "سعر الكيلوغرام"], price_per_piece: ["Price per piece", "سعر القطعة"],
  comma_unclear: ["Is that {a} or {b}? Type it that way.", "هل تقصد {a} أم {b}؟ اكتبه بهذا الشكل."], number_unclear: ["This number is not clear. Type it like {n}.", "هذا الرقم غير واضح. اكتبه هكذا: {n}."], "err.unread": ["Correct the number marked in red, then save.", "صحّح الرقم المحدد بالأحمر، ثم احفظ."],
  whole_dish: ["The dish name, meal and date change for every item in this dish.", "يتغيّر اسم الطبخة والوجبة والتاريخ لجميع مواد هذه الطبخة."],
  price_hint: ["Type either price. The other is worked out for you.", "اكتب أحد السعرين ويُحسب الآخر تلقائياً."], received_on: ["Received on", "تاريخ الاستلام"],
  save_another: ["Save and add another", "حفظ وإضافة آخر"], new_item: ["Add “{name}” as a new item", "إضافة «{name}» كمادة جديدة"],
  received_empty: ["No deliveries in these dates", "لا يوجد وارد في هذه الفترة"], received_empty_text: ["Add what arrives in the kitchen store. It shows in Available straight away.", "أضف ما يصل إلى مخزن المطبخ وسيظهر في المتوفر مباشرةً."],
  deliveries: ["Deliveries", "الواردات"], per_kg: ["/kg", "/كغ"], per_piece: ["/piece", "/قطعة"],

  // Used
  add_food: ["Add food cooked", "إضافة طبخة"], edit_used: ["Edit item used", "تعديل المادة المصروفة"], dish: ["What was cooked", "ماذا طُبخ"], dish_hint: ["Chicken biryani", "برياني دجاج"], cooked_on: ["Cooked on", "تاريخ الطبخ"],
  items_used: ["Items used", "المواد المصروفة"], add_item: ["Add another item", "إضافة مادة أخرى"], left_n: ["{n} left", "متبقٍّ {n}"], not_enough: ["Only {n} left", "المتبقي {n} فقط"],
  used_empty: ["No food recorded in these dates", "لا توجد طبخات في هذه الفترة"], used_empty_text: ["Add what was cooked and which items went into it.", "أضف ما طُبخ والمواد التي دخلت فيه."], choose_item: ["Choose an item", "اختر مادة"], more_items: ["Type more of the name to see the rest", "اكتب المزيد من الاسم لرؤية البقية"], no_match: ["No item with that name in stock", "لا توجد مادة بهذا الاسم في المخزون"],

  // Available
  search_items: ["Search items", "ابحث عن مادة"], out: ["Out", "نفد"], low: ["Low", "منخفض"], all: ["All", "الكل"], running_low: ["Running low", "على وشك النفاد"],
  received_n: ["Received {n}", "الوارد {n}"], used_n: ["Used {n}", "المصروف {n}"], worth: ["Worth {n}", "القيمة {n}"], avg_price: ["Average {n}", "المتوسط {n}"], low_at: ["Warns at {n}", "ينبّه عند {n}"],
  edit_item: ["Edit item", "تعديل المادة"], item_name: ["Item name", "اسم المادة"], low_level: ["Warn when it drops to (optional)", "نبّه عندما تنخفض إلى (اختياري)"],
  available_empty: ["Nothing in stock yet", "لا يوجد مخزون بعد"], available_empty_text: ["Items appear here after the first delivery is added in Received.", "تظهر المواد هنا بعد إضافة أول وارد."], nothing_found: ["Nothing matches", "لا توجد نتائج"],
  delete_item: ["Delete this item?", "حذف هذه المادة؟"],
  unit_title: ["Change the unit of {name}?", "تغيير وحدة {name}؟"], unit_change: ["Change unit", "تغيير الوحدة"],
  unit_text: ["Amounts already entered keep their numbers: {a} received becomes {b}. Nothing is converted.", "تبقى الأرقام المُدخلة كما هي: الوارد {a} يصبح {b}. لا يُحوَّل أي شيء."],

  // Customers
  add_people: ["Add who ate", "إضافة عدد الأشخاص"], edit_people: ["Edit who ate", "تعديل عدد الأشخاص"], customers_n: ["Customers", "الزبائن"], employees: ["Employees", "الموظفون"], contractors: ["Contractors", "المقاولون"],
  contractor_name: ["Contractor name", "اسم المقاول"], workers: ["Workers", "العمال"], add_contractor: ["Add a contractor", "إضافة مقاول"], people_total: ["{n} people ate", "عدد الأشخاص {n}"], people: ["People", "الأشخاص"],
  people_empty: ["No meals counted in these dates", "لم تُسجَّل أعداد في هذه الفترة"], people_empty_text: ["After each meal, add how many customers, employees and contractor workers ate.", "بعد كل وجبة أضف عدد الزبائن والموظفين وعمال المقاولين الذين أكلوا."], no_contractors: ["None", "لا يوجد"],

  // Overview
  range_7: ["7 days", "7 أيام"], range_30: ["30 days", "30 يوماً"], range_month: ["This month", "هذا الشهر"], range_last: ["Last month", "الشهر الماضي"], range_custom: ["Choose dates", "اختيار تواريخ"], from: ["From", "من"], to: ["To", "إلى"],
  spent: ["Spent on deliveries", "المدفوع على الوارد"], food_cost: ["Cost of food used", "تكلفة المواد المصروفة"], people_fed: ["People fed", "عدد الأشخاص"], cost_person: ["Cost per person", "التكلفة للشخص"], stock_value: ["Stock value now", "قيمة المخزون الآن"],
  chart_money: ["Received and used, by day", "الوارد والمصروف يومياً"], chart_money_week: ["Received and used, by week", "الوارد والمصروف أسبوعياً"], chart_people: ["People fed, by day", "عدد الأشخاص يومياً"], chart_people_week: ["People fed, by week", "عدد الأشخاص أسبوعياً"],
  chart_items: ["Items that cost the most", "المواد الأعلى تكلفة"], chart_who: ["Who ate", "من أكل"], chart_meals: ["Cost per person, by meal", "التكلفة للشخص حسب الوجبة"], by_contractor: ["Workers by contractor", "العمال حسب المقاول"],
  see_table: ["Show as table", "عرض كجدول"], see_chart: ["Show as chart", "عرض كمخطط"], export: ["Export to Excel", "تصدير إلى إكسل"], exporting: ["Preparing the file", "جارٍ تجهيز الملف"], exported: ["Excel file saved", "تم حفظ ملف إكسل"],
  overview_empty: ["Nothing recorded in these dates", "لا توجد بيانات في هذه الفترة"], overview_empty_text: ["Charts fill in as deliveries, food and people are added.", "تمتلئ المخططات عند إضافة الوارد والطبخات وعدد الأشخاص."],
  week_of: ["Week of {date}", "أسبوع {date}"], unit: ["Unit", "الوحدة"], unit_price: ["Unit price", "سعر الوحدة"], added_by: ["Added by", "أضافه"], cost: ["Cost", "التكلفة"], left: ["Left", "المتبقي"], value: ["Value", "القيمة"], average: ["Average price", "متوسط السعر"], summary: ["Summary", "الملخص"], period: ["Period", "الفترة"],

  // Users
  add_user: ["Add user", "إضافة مستخدم"], edit_user: ["Edit user", "تعديل المستخدم"], seats: ["{n} of 10 users", "{n} من 10 مستخدمين"], full_name: ["Name", "الاسم"], role: ["Role", "الدور"],
  role_manager: ["Manager", "مدير"], role_chef: ["Chef", "طاهٍ"], role_storage: ["Storage keeper", "أمين مخزن"], role_custom: ["Custom", "مخصص"],
  role_chef_text: ["Adds food cooked and who ate. Sees what is available, without prices.", "يضيف الطبخات وعدد الأشخاص، ويرى المتوفر من دون أسعار."], role_storage_text: ["Adds deliveries with their cost. Sees what is available.", "يضيف الوارد وتكلفته، ويرى المتوفر."], role_custom_text: ["You choose what this person sees and adds.", "تختار أنت ما يراه هذا الشخص وما يضيفه."],
  perm_none: ["Hidden", "مخفي"], perm_view: ["Can see", "يرى"], perm_add: ["Can add", "يضيف"], perm_prices: ["Sees prices", "يرى الأسعار"], prices_forced: ["Needed for Overview and for adding deliveries.", "مطلوب لعرض النظرة العامة ولإضافة الوارد."],
  reset_password: ["Set a new password", "تعيين كلمة مرور جديدة"], new_password: ["New password", "كلمة المرور الجديدة"], password_set: ["Password changed", "تم تغيير كلمة المرور"], password_reset_text: ["{name} is signed out everywhere and uses this password from now on.", "سيُسجَّل خروج {name} من كل الأجهزة، وسيستخدم كلمة المرور هذه من الآن."],
  remove_user: ["Remove {name}?", "إزالة {name}؟"], remove_user_text: ["They lose access now. What they entered stays, and you can restore them later.", "يفقد الوصول فوراً. يبقى ما أدخله، ويمكنك استعادته لاحقاً."], restore: ["Restore", "استعادة"], removed: ["Removed", "تمت إزالته"], restored: ["Restored", "تمت الاستعادة"],
  last_seen: ["Last here {when}", "آخر دخول {when}"], never_seen: ["Has not signed in yet", "لم يسجل الدخول بعد"], user_ready: ["{name} can sign in now", "يمكن لـ{name} الدخول الآن"], user_ready_text: ["Send these details to them. The password is not shown again.", "أرسل إليه هذه البيانات. لن تظهر كلمة المرور مرة أخرى."], you: ["You", "أنت"], suggest_password: ["Make one for me", "أنشئ واحدة لي"],

  // Settings
  language: ["Language", "اللغة"], company: ["Company", "الشركة"], subscription: ["Subscription", "الاشتراك"], ends_on: ["Ends on {date}, {days} left", "ينتهي في {date}، متبقٍّ {days}"], ended_on: ["Ended on {date}", "انتهى في {date}"], change_password: ["Change my password", "تغيير كلمة مروري"], install_app: ["Install the app", "تثبيت التطبيق"],
  current_password: ["Current password", "كلمة المرور الحالية"], "err.current": ["The current password is wrong.", "كلمة المرور الحالية غير صحيحة."],
  version: ["Version {n}", "الإصدار {n}"],

  // Help
  help_title: ["Ask for help", "اطلب المساعدة"], help_text: ["Write what you need. Support can open your company's account, look at the problem and answer here.", "اكتب ما تحتاجه. يستطيع الدعم فتح حساب شركتك ومعاينة المشكلة والرد عليك هنا."], message: ["Message", "الرسالة"], send: ["Send", "إرسال"], support: ["Support", "الدعم"], no_messages: ["No messages yet", "لا توجد رسائل بعد"],

  // History
  history_empty: ["No changes yet", "لا توجد تغييرات بعد"], history_empty_text: ["When someone edits or deletes an entry, it is listed here with the old and new values.", "عندما يعدّل أحد إدخالاً أو يحذفه يظهر هنا مع القيم القديمة والجديدة."],
  "h_receipt.edit": ["edited a delivery", "عدّل وارداً"], "h_receipt.delete": ["deleted a delivery", "حذف وارداً"], "h_usage.edit": ["edited an item used", "عدّل مادة مصروفة"], "h_usage.delete": ["deleted an item used", "حذف مادة مصروفة"],
  "h_people.edit": ["edited who ate", "عدّل عدد الأشخاص"], "h_people.delete": ["deleted who ate", "حذف عدد الأشخاص"], "h_item.edit": ["edited an item", "عدّل مادة"], "h_item.delete": ["deleted an item", "حذف مادة"],
  "h_member.add": ["added a user", "أضاف مستخدماً"], "h_member.edit": ["edited a user", "عدّل مستخدماً"], "h_member.password": ["set a new password for a user", "عيّن كلمة مرور جديدة لمستخدم"], "h_company.edit": ["changed the company details", "غيّر بيانات الشركة"],
  "h_licence.shorten": ["shortened the subscription", "قلّص مدة الاشتراك"], "h_licence.start": ["opened the account", "فتح الحساب"], "h_licence.renew": ["renewed the subscription", "جدّد الاشتراك"], "h_licence.lock": ["locked the account", "قفل الحساب"], "h_licence.unlock": ["unlocked the account", "ألغى قفل الحساب"],
  f_item: ["Item", "المادة"], f_unit: ["Unit", "الوحدة"], f_qty: ["Amount", "الكمية"], f_total: ["Total cost", "التكلفة الكلية"], f_date: ["Date", "التاريخ"], f_note: ["Note", "ملاحظة"], f_dish: ["Food", "الطبخة"], f_meal: ["Meal", "الوجبة"], f_customers: ["Customers", "الزبائن"], f_employees: ["Employees", "الموظفون"], f_contractors: ["Contractors", "المقاولون"], f_low_level: ["Low level", "حد التنبيه"], f_username: ["Username", "اسم المستخدم"], f_full_name: ["Name", "الاسم"], f_role: ["Role", "الدور"], f_active: ["Has access", "لديه وصول"], f_name: ["Name", "الاسم"], f_days: ["Days", "الأيام"], f_expires_at: ["Ends", "ينتهي"], yes: ["Yes", "نعم"], no: ["No", "لا"], f_perms: ["Permissions", "الصلاحيات"],

  // Owner's panel
  owner_title: ["Owner sign in", "دخول المالك"], companies: ["Companies", "الشركات"], codes: ["Codes", "الرموز"], messages: ["Messages", "الرسائل"],
  authenticator: ["Authenticator", "تطبيق المصادقة"], auth_code: ["6-digit code from your authenticator app", "الرمز المكوّن من 6 أرقام من تطبيق المصادقة"], verify: ["Verify", "تحقق"],
  auth_off: ["Your panel controls every customer. Add an authenticator app so a stolen password is not enough to get in.", "تتحكم لوحتك بجميع العملاء. أضف تطبيق مصادقة كي لا تكفي كلمة مرور مسروقة للدخول."], auth_on: ["On. You need your authenticator app to sign in.", "مفعّل. تحتاج إلى تطبيق المصادقة لتسجيل الدخول."], auth_setup: ["Set up authenticator", "إعداد تطبيق المصادقة"], auth_scan: ["Scan this with Google Authenticator or a similar app, then type the code it shows.", "امسح هذا الرمز بتطبيق Google Authenticator أو ما يشبهه، ثم اكتب الرمز الظاهر."], auth_key: ["Or type this key into the app", "أو اكتب هذا المفتاح في التطبيق"],
  make_codes: ["Make codes", "إنشاء رموز"], lasts: ["Subscription length", "مدة الاشتراك"], plan_month: ["1 month (30 days)", "شهر (30 يوماً)"], plan_year: ["1 year (365 days)", "سنة (365 يوماً)"], plan_custom: ["Other", "أخرى"], number_days: ["Number of days", "عدد الأيام"], use_before: ["Must be used before the end of", "يجب استخدامه قبل نهاية"], how_many: ["How many codes", "عدد الرموز"], code_note: ["Who is it for (optional)", "لمن هذا الرمز (اختياري)"],
  codes_ready: ["New codes", "رموز جديدة"], copy_all: ["Copy all", "نسخ الكل"], codes_empty: ["No codes yet", "لا توجد رموز بعد"], codes_empty_text: ["Make a code after a customer pays, then send it to them.", "أنشئ رمزاً بعد أن يدفع العميل ثم أرسله إليه."],
  st_ready: ["Ready", "جاهز"], st_used: ["Used", "مُستخدم"], st_cancelled: ["Cancelled", "ملغى"], st_expired: ["Expired", "منتهٍ"], st_active: ["Active", "فعّال"], st_locked: ["Locked", "مقفل"], cancel_code: ["Cancel this code?", "إلغاء هذا الرمز؟"], cancel_code_text: ["Nobody will be able to use it.", "لن يتمكن أحد من استخدامه."], cancel_it: ["Cancel code", "إلغاء الرمز"], keep_it: ["Keep it", "إبقاؤه"], use_by: ["Use by {date}", "صالح حتى {date}"], used_by: ["Used by {name} on {date}", "استخدمته {name} في {date}"],
  companies_empty: ["No customers yet", "لا يوجد عملاء بعد"], companies_empty_text: ["A company appears here when it uses one of your codes.", "تظهر الشركة هنا عندما تستخدم أحد رموزك."], open_company: ["Open", "فتح"], manage: ["Manage", "إدارة"], add_time: ["Add time", "إضافة مدة"], add_days: ["Add {days}", "إضافة {days}"], lock: ["Lock", "قفل"], unlock: ["Unlock", "إلغاء القفل"], lock_title: ["Lock {name}?", "قفل {name}؟"], lock_text: ["Nobody there can use the app until you unlock it. Their data stays.", "لن يتمكن أحد فيها من استخدام التطبيق حتى تلغي القفل. تبقى بياناتها."], private_note: ["Private note, only you see it", "ملاحظة خاصة لا يراها غيرك"], search_companies: ["Search companies", "ابحث عن شركة"], users_n: ["Users: {n}", "المستخدمون: {n}"], take_days: ["Take back {days}", "خصم {days}"], time_taken: ["Time taken back", "تم خصم المدة"], time_added: ["Time added", "تمت إضافة المدة"],
  support_mode: ["You are inside {name} as support. Changes you make are recorded.", "أنت داخل {name} بصفة دعم. تُسجَّل التغييرات التي تجريها."], leave: ["Leave", "خروج"], reply: ["Reply", "رد"], messages_empty: ["No messages", "لا توجد رسائل"], messages_empty_text: ["When a user asks for help, the message appears here.", "عندما يطلب مستخدم المساعدة تظهر رسالته هنا."],
  site: ["Web address of the app", "عنوان التطبيق على الويب"], site_help: ["Where people open AxialKitchen on a computer. New users get it together with their password.", "العنوان الذي يُفتح منه أكسيال كيتشن على الحاسوب. يصل إلى المستخدمين الجدد مع كلمة المرور."], "err.site": ["Type the web address like this: https://kitchen.example.com", "اكتب عنوان الويب هكذا: https://kitchen.example.com"],
  contact_details: ["Contact details and prices", "بيانات التواصل والأسعار"], contact_details_text: ["Shown on the first page and when a subscription ends.", "تظهر في الصفحة الأولى وعند انتهاء الاشتراك."], whatsapp_help: ["Country code first, numbers only: 9647701234567", "ابدأ برمز الدولة، أرقام فقط: 9647701234567"], phone: ["Phone", "الهاتف"], notice: ["Notice to everyone (optional)", "إشعار للجميع (اختياري)"], notice_help: ["Shows at the top of the app for every customer.", "يظهر أعلى التطبيق لجميع العملاء."], monthly_price: ["Monthly price (USD)", "السعر الشهري (دولار)"], yearly_price: ["Yearly price (USD)", "السعر السنوي (دولار)"],

  // Problems
  sent_title: ["Is this a new entry?", "هل هذا إدخال جديد؟"], sent_text: ["Your earlier save did get through and is already in the list. If this is another entry, save it too. If you only corrected the same one, it stays as first saved, and a manager can edit it in the list.", "وصل ما حفظته قبل قليل وهو موجود في القائمة. إذا كان هذا إدخالاً آخر فاحفظه أيضاً. وإذا كنت تصحّح الإدخال نفسه فسيبقى كما حُفظ أول مرة، ويمكن للمدير تعديله من القائمة."],
  sent_same: ["No, the same one", "لا، هو نفسه"], sent_new: ["Yes, save it too", "نعم، احفظه أيضاً"],
  "err.sent_before": ["Your last try did get through. Check the new end date before you change it again.", "وصلت محاولتك الأخيرة. تحقق من تاريخ الانتهاء الجديد قبل تغييره مرة أخرى."],
  "err.changed": ["Someone else has just changed this entry. Close it and open it again to see their change.", "عدّل شخص آخر هذا الإدخال للتو. أغلقه وافتحه مجدداً لرؤية التعديل."],
  "err.unit_used": ["Amounts are already entered for this item in its old unit.", "توجد كميات مُدخلة لهذه المادة بوحدتها القديمة."],
  "err.screen": ["This screen could not open. What you saved is safe.", "تعذّر فتح هذه الشاشة. ما حفظته آمن."],
  "err.webview": ["This phone needs an update before it can save files. Open the Play Store and update \"Android System WebView\" and \"Chrome\".", "يحتاج هذا الهاتف إلى تحديث قبل أن يحفظ الملفات. افتح متجر بلاي وحدّث \"Android System WebView\" و\"Chrome\"."],
  "err.unknown": ["Something went wrong and nothing was saved. Try again.", "حدث خطأ ولم يُحفظ شيء. حاول مرة أخرى."], "err.network": ["Can't reach the server. Check your internet and try again.", "تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مجدداً."],
  "err.login": ["The company ID, username or password is wrong.", "معرّف الشركة أو اسم المستخدم أو كلمة المرور غير صحيح."], "err.owner_login": ["The email or password is wrong.", "البريد الإلكتروني أو كلمة المرور غير صحيح."], "err.many_tries": ["Too many tries. Wait a few minutes, then try again.", "محاولات كثيرة. انتظر بضع دقائق ثم حاول مجدداً."], "err.signin": ["Your access has changed. Sign in again.", "تغيّرت صلاحية دخولك. سجّل الدخول مجدداً."],
  "err.update": ["Update the app to continue.", "حدّث التطبيق للمتابعة."], "err.forbidden": ["You don't have permission for this. Ask your manager.", "ليست لديك صلاحية لهذا. اسأل المدير."], "err.locked": ["This account is locked.", "هذا الحساب مقفل."], "err.expired": ["The subscription has ended.", "انتهى الاشتراك."],
  "err.missing": ["This entry no longer exists.", "هذا الإدخال لم يعد موجوداً."], "err.date": ["Choose a date that is not in the future.", "اختر تاريخاً ليس في المستقبل."], "err.date_empty": ["Choose a date.", "اختر تاريخاً."], "err.year": ["Type all four digits of the year.", "اكتب السنة بأربعة أرقام."], "err.range_order": ["The first date must come before the second.", "يجب أن يكون التاريخ الأول قبل الثاني."], "err.range": ["Choose dates no more than 400 days apart.", "اختر فترة لا تزيد على 400 يوم."], "err.amount": ["Enter an amount above zero.", "أدخل كمية أكبر من صفر."], "err.cost": ["Enter the cost, zero or more.", "أدخل التكلفة، صفر أو أكثر."], "err.price": ["Enter both prices, for example 100 and 1000.", "أدخل السعرين، مثلاً 100 و1000."],
  "err.note": ["That text is too long.", "هذا النص طويل جداً."], "err.unit": ["Choose kilograms or pieces.", "اختر كيلوغرام أو قطع."], "err.item_name": ["Enter the item's name, up to 80 letters.", "أدخل اسم المادة، حتى 80 حرفاً."], "err.item_exists": ["Another item already has this name.", "توجد مادة أخرى بهذا الاسم."], "err.item_unit": ["{item} is measured in {unit}. Use the same unit.", "تُقاس مادة {item} بوحدة {unit}. استخدم الوحدة نفسها."], "err.item_in_use": ["This item has deliveries or food recorded, so it can't be deleted.", "لهذه المادة واردات أو طبخات مسجلة، لذلك لا يمكن حذفها."],
  "err.stock": ["Not enough {item}. It is {short} short.", "كمية {item} لا تكفي. ينقصها {short}."], "err.meal": ["Choose the meal.", "اختر الوجبة."], "err.dish": ["Enter what was cooked.", "أدخل ما طُبخ."], "err.lines": ["Add at least one item.", "أضف مادة واحدة على الأقل."], "err.contractor": ["Enter the contractor's name.", "أدخل اسم المقاول."], "err.contractor_twice": ["{name} is listed twice. Put all their workers on one line.", "{name} مكرر. ضع جميع عماله في سطر واحد."], "err.people": ["Enter whole numbers of people.", "أدخل أعداداً صحيحة للأشخاص."], "err.people_none": ["Enter at least one person.", "أدخل شخصاً واحداً على الأقل."], "err.meal_exists": ["This meal is already counted for that date. The manager can edit it.", "سُجّلت هذه الوجبة لذلك التاريخ. يمكن للمدير تعديلها."],
  "err.role": ["Choose a role.", "اختر دوراً."], "err.role_empty": ["Let this person see at least one tab.", "اسمح لهذا الشخص برؤية تبويب واحد على الأقل."], "err.seats": ["All 10 user places are taken. Remove someone first.", "جميع أماكن المستخدمين العشرة مشغولة. أزل أحدهم أولاً."], "err.full_name": ["Enter a name, up to 60 letters.", "أدخل اسماً، حتى 60 حرفاً."], "err.username": ["Use 3 to 30 small English letters or numbers for the username.", "استخدم من 3 إلى 30 حرفاً إنجليزياً صغيراً أو رقماً لاسم المستخدم."], "err.username_taken": ["That username is taken. If they were removed, restore them instead.", "اسم المستخدم هذا مأخوذ. إذا كان صاحبه قد أُزيل فاستعده بدلاً من ذلك."], "err.password": ["Use a password of 8 to 72 characters.", "استخدم كلمة مرور من 8 إلى 72 حرفاً."], "err.same_password": ["Choose a password different from the current one.", "اختر كلمة مرور مختلفة عن الحالية."],
  "err.company_name": ["Enter the company's name, up to 80 letters.", "أدخل اسم الشركة، حتى 80 حرفاً."], "err.slug": ["Use 3 to 30 small English letters, numbers or dashes for the company ID.", "استخدم من 3 إلى 30 حرفاً إنجليزياً صغيراً أو رقماً أو شرطة لمعرّف الشركة."], "err.slug_taken": ["That company ID is taken. If it is your company, sign in and enter the code there. If not, choose another ID.", "معرّف الشركة هذا مأخوذ. إذا كانت شركتك فسجّل الدخول وأدخل الرمز هناك، وإلا فاختر معرّفاً آخر."],
  "err.code": ["That code is not valid. Check it against the one we sent you.", "هذا الرمز غير صالح. قارنه بالرمز الذي أرسلناه إليك."], "err.code_used": ["That code has already been used.", "استُخدم هذا الرمز من قبل."], code_yours: ["If you used it, your company is open: sign in.", "إذا كنت أنت من استخدمه فشركتك مفتوحة: سجّل الدخول."], signed_out: ["You have been signed out. Sign in again to carry on.", "تم تسجيل خروجك. سجّل الدخول مجدداً للمتابعة."], "err.code_expired": ["That code was not used in time. Contact us for a new one.", "انتهت مهلة استخدام هذا الرمز. تواصل معنا للحصول على رمز جديد."], "err.auth_code": ["That code is wrong or too old. Type the newest one.", "هذا الرمز خاطئ أو قديم. اكتب أحدث رمز."],
  "err.message": ["Write a message, up to 2,000 letters.", "اكتب رسالة، حتى 2000 حرف."], "err.slow_down": ["Too many messages at once. Wait a few minutes.", "رسائل كثيرة دفعة واحدة. انتظر بضع دقائق."], "err.count": ["Make 1 to 100 codes at a time.", "أنشئ من 1 إلى 100 رمز في المرة."], "err.days": ["Enter 1 to 3,650 days.", "أدخل من 1 إلى 3650 يوماً."], "err.redeem_by": ["Choose a date from today on.", "اختر تاريخاً من اليوم فصاعداً."], "err.phone": ["Use numbers only, with the country code.", "استخدم الأرقام فقط مع رمز الدولة."], "err.email": ["That email address is not complete.", "عنوان البريد الإلكتروني غير مكتمل."],
} satisfies Record<string, [string, string]>;

export type Word = keyof typeof words;
