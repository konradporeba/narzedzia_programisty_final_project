/* Calorie Intake Calculator — frontend-only, persists to localStorage. */
(function () {
  "use strict";

  var STORAGE_KEY = "calorie-intake-v1";
  var THEME_KEY = "calorie-intake-theme";
  var DEFAULT_GOAL = 2000;

  /* ---------- Pure helpers ---------- */

  function todayKey(date) {
    var d = date || new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function formatDateLabel(date) {
    try {
      return (date || new Date()).toLocaleDateString(undefined, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric"
      });
    } catch (e) {
      return todayKey(date);
    }
  }

  function kcal(n) {
    var rounded = Math.round(n * 10) / 10;
    return rounded.toLocaleString(undefined, { maximumFractionDigits: 1 });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseNonNegative(value) {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    var n = Number(value);
    if (!isFinite(n) || n < 0) return null;
    return n;
  }

  function newId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  /* ---------- Predefined products ---------- */
  // Built-in foods with fixed calories per the listed portion.
  // (Values are rounded typical estimates; edit freely.)
  var PREDEFINED_PRODUCTS = [
    { id: "egg", name: "Egg", portion: "1 large egg", calories: 78 },
    { id: "apple", name: "Apple", portion: "1 medium", calories: 95 },
    { id: "banana", name: "Banana", portion: "1 medium", calories: 105 },
    { id: "orange", name: "Orange", portion: "1 medium", calories: 62 },
    { id: "bread", name: "Bread", portion: "1 slice white", calories: 79 },
    { id: "oats", name: "Oats", portion: "40 g dry", calories: 150 },
    { id: "rice", name: "Rice", portion: "100 g cooked", calories: 130 },
    { id: "pasta", name: "Pasta", portion: "100 g cooked", calories: 131 },
    { id: "potato", name: "Potato", portion: "1 medium", calories: 161 },
    { id: "chicken-breast", name: "Chicken breast", portion: "100 g cooked", calories: 165 },
    { id: "beef", name: "Beef", portion: "100 g cooked", calories: 250 },
    { id: "salmon", name: "Salmon", portion: "100 g cooked", calories: 206 },
    { id: "milk", name: "Milk", portion: "250 ml (1 cup, 2%)", calories: 122 },
    { id: "yogurt", name: "Yogurt", portion: "150 g plain", calories: 100 },
    { id: "cheese", name: "Cheese", portion: "30 g cheddar", calories: 120 },
    { id: "butter", name: "Butter", portion: "1 tbsp", calories: 102 },
    { id: "olive-oil", name: "Olive oil", portion: "1 tbsp", calories: 119 },
    { id: "almonds", name: "Almonds", portion: "30 g", calories: 174 },
    { id: "broccoli", name: "Broccoli", portion: "100 g", calories: 34 },
    { id: "tomato", name: "Tomato", portion: "1 medium", calories: 22 }
  ];

  function findProduct(id) {
    for (var i = 0; i < PREDEFINED_PRODUCTS.length; i++) {
      if (PREDEFINED_PRODUCTS[i].id === id) return PREDEFINED_PRODUCTS[i];
    }
    return null;
  }

  /* ---------- Daily calorie needs ---------- */
  // Activity multipliers applied to BMR (Mifflin-St Jeor) to get TDEE.
  var LIFESTYLE_MULTIPLIERS = {
    sedentary: 1.2,        // little or no exercise
    light: 1.375,          // light exercise 1-3 days/week
    moderate: 1.55,        // moderate exercise 3-5 days/week
    active: 1.725,         // hard exercise 6-7 days/week
    "very-active": 1.9     // very hard exercise & physical job
  };

  function lifestyleMultiplier(id) {
    return Object.prototype.hasOwnProperty.call(LIFESTYLE_MULTIPLIERS, id)
      ? LIFESTYLE_MULTIPLIERS[id]
      : null;
  }

  // Optimal daily calorie intake (kcal) to maintain weight.
  // Mifflin-St Jeor BMR * activity multiplier. Returns null on invalid input.
  function calculateDailyCalories(input) {
    var o = input || {};
    var age = Number(o.age);
    var weightKg = Number(o.weightKg);
    var heightCm = Number(o.heightCm);
    var sex = o.sex;
    var multiplier = lifestyleMultiplier(o.lifestyle);

    if (!isFinite(age) || !isFinite(weightKg) || !isFinite(heightCm)) return null;
    if (age <= 0 || weightKg <= 0 || heightCm <= 0) return null;
    if (multiplier === null) return null;

    var bmr;
    if (sex === "male") {
      bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
    } else if (sex === "female") {
      bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
    } else {
      return null;
    }

    return Math.round(bmr * multiplier);
  }

  /* ---------- State ---------- */

  function emptyCalorieNeeds() {
    return {
      completed: false,   // true once daily calorie needs were calculated and goal set
      result: null,       // last calculated daily calorie needs (kcal)
      fields: {           // last entered values, prefilled for recalculation
        age: "",
        sex: "female",
        lifestyle: "moderate",
        weightKg: "",
        heightCm: ""
      }
    };
  }

  function emptyState() {
    return { goal: DEFAULT_GOAL, days: {}, calorieNeeds: emptyCalorieNeeds() };
  }

  function normalizeCalorieNeedsFields(raw) {
    var f = raw && typeof raw === "object" ? raw : {};
    var lifestyle = typeof f.lifestyle === "string" && lifestyleMultiplier(f.lifestyle) !== null
      ? f.lifestyle
      : "moderate";
    return {
      age: f.age == null ? "" : String(f.age),
      sex: f.sex === "male" ? "male" : "female",
      lifestyle: lifestyle,
      weightKg: f.weightKg == null ? "" : String(f.weightKg),
      heightCm: f.heightCm == null ? "" : String(f.heightCm)
    };
  }

  function normalizeCalorieNeeds(raw) {
    var needs = emptyCalorieNeeds();
    if (!raw || typeof raw !== "object") return needs;
    needs.completed = raw.completed === true;
    var result = parseNonNegative(raw.result);
    needs.result = result === null ? null : result;
    needs.fields = normalizeCalorieNeedsFields(raw.fields);
    return needs;
  }

  function normalize(raw) {
    var state = emptyState();
    if (raw && typeof raw === "object") {
      var goal = parseNonNegative(raw.goal);
      if (goal !== null) state.goal = goal;
      if (raw.days && typeof raw.days === "object") {
        Object.keys(raw.days).forEach(function (key) {
          var list = raw.days[key];
          if (!Array.isArray(list)) return;
          state.days[key] = list
            .filter(function (e) { return e && typeof e === "object"; })
            .map(function (e) {
              return {
                id: typeof e.id === "string" ? e.id : newId(),
                name: typeof e.name === "string" ? e.name : "",
                calories: parseNonNegative(e.calories) || 0,
                meal: typeof e.meal === "string" ? e.meal : "Snack"
              };
            });
        });
      }
      state.calorieNeeds = normalizeCalorieNeeds(raw.calorieNeeds);
    }
    return state;
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? normalize(JSON.parse(raw)) : emptyState();
    } catch (e) {
      return emptyState();
    }
  }

  function save(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      /* storage unavailable (e.g. private mode); app still works in-memory */
    }
  }

  function todayEntries(state) {
    return state.days[todayKey()] || [];
  }

  function totalCalories(entries) {
    return entries.reduce(function (sum, e) { return sum + e.calories; }, 0);
  }

  /* ---------- Calorie needs section ---------- */

  function calorieNeedsCompleted(state) {
    return !!(state && state.calorieNeeds && state.calorieNeeds.completed);
  }

  function calorieNeedsSuccessMessage(kcalTarget) {
    return "Your optimal daily intake is " + kcal(kcalTarget) + " kcal. Daily goal set.";
  }

  // Fold / unfold the section. Recalculation is always possible while it can be reopened.
  function setCalorieNeedsExpanded(expanded) {
    if (els.calorieNeeds) els.calorieNeeds.open = expanded;
  }

  function showCalorieNeedsResult(message, isError) {
    if (!els.calorieNeedsResult) return;
    els.calorieNeedsResult.textContent = message;
    if (els.calorieNeedsResult.classList && typeof els.calorieNeedsResult.classList.toggle === "function") {
      els.calorieNeedsResult.classList.toggle("error", !!isError);
    }
    els.calorieNeedsResult.hidden = false;
  }

  function restoreCalorieNeedsFields(state) {
    var needs = (state && state.calorieNeeds) || emptyCalorieNeeds();
    var fields = needs.fields || emptyCalorieNeeds().fields;
    if (els.needsAge) els.needsAge.value = fields.age || "";
    if (els.needsSex) els.needsSex.value = fields.sex === "male" ? "male" : "female";
    if (els.needsLifestyle) els.needsLifestyle.value = fields.lifestyle || "moderate";
    if (els.needsWeight) els.needsWeight.value = fields.weightKg || "";
    if (els.needsHeight) els.needsHeight.value = fields.heightCm || "";
  }

  /* ---------- Rendering ---------- */

  var els = {};

  function render(state) {
    var entries = todayEntries(state);
    var total = totalCalories(entries);
    var goal = state.goal;
    var remaining = goal - total;
    var pct = goal > 0 ? Math.min(total / goal, 1) * 100 : (total > 0 ? 100 : 0);
    var over = total > goal;

    els.total.textContent = kcal(total);
    els.goalDisplay.textContent = kcal(goal);
    els.remaining.textContent = kcal(Math.abs(remaining));
    els.remainingLabel.textContent = over ? "Over" : "Remaining";
    els.remaining.classList.toggle("over", over);

    els.progressFill.style.width = pct.toFixed(1) + "%";
    els.progressFill.classList.toggle("over", over);
    els.progressFill.classList.toggle("complete", !over && goal > 0 && total === goal);
    els.progress.setAttribute("aria-valuenow", String(Math.round(pct)));

    els.entries.innerHTML = entries
      .map(function (e) {
        return (
          '<li class="entry">' +
            '<div class="entry-info">' +
              '<div class="entry-name">' + escapeHtml(e.name || "Unnamed food") + "</div>" +
              '<div class="entry-meal">' + escapeHtml(e.meal) + "</div>" +
            "</div>" +
            '<div class="entry-calories">' + kcal(e.calories) + " kcal</div>" +
            '<button type="button" class="entry-remove" data-remove="' + escapeHtml(e.id) +
              '" aria-label="Remove ' + escapeHtml(e.name || "entry") + '">&#10005;</button>' +
          "</li>"
        );
      })
      .join("");

    els.emptyState.hidden = entries.length > 0;
    els.resetDay.disabled = entries.length === 0;
  }

  /* ---------- Actions ---------- */

  function showError(msg) {
    els.formError.textContent = msg;
    els.formError.hidden = false;
  }

  function clearError() {
    els.formError.textContent = "";
    els.formError.hidden = true;
  }

/* ---------- Theme (dark / light) ---------- */

  function systemPrefersDark() {
    return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  function applyTheme(theme) {
    var dark = theme === "dark";
    var root = document.documentElement;
    if (root && typeof root.setAttribute === "function") {
      root.setAttribute("data-theme", dark ? "dark" : "light");
      try { root.style.colorScheme = dark ? "dark" : "light"; } catch (e) {}
    }
    if (els.themeToggle) {
      els.themeToggle.checked = dark;
      if (typeof els.themeToggle.setAttribute === "function") {
        els.themeToggle.setAttribute("aria-checked", dark ? "true" : "false");
      }
    }
  }

  function setTheme(theme) {
    applyTheme(theme);
    try { window.localStorage.setItem(THEME_KEY, theme); } catch (e) {}
  }

  function initTheme() {
    var saved = null;
    try { saved = window.localStorage.getItem(THEME_KEY); } catch (e) {}
    var theme = (saved === "dark" || saved === "light")
      ? saved
      : (systemPrefersDark() ? "dark" : "light");
    applyTheme(theme);

    if (els.themeToggle && typeof els.themeToggle.addEventListener === "function") {
      els.themeToggle.addEventListener("change", function () {
        setTheme(els.themeToggle.checked ? "dark" : "light");
      });
    }
  }

  /* ---------- Init ---------- */

  function init() {
    els.today = document.getElementById("today");
    els.total = document.getElementById("total");
    els.goalDisplay = document.getElementById("goal-display");
    els.remaining = document.getElementById("remaining");
    els.remainingLabel = document.getElementById("remaining-label");
    els.progress = document.getElementById("progress");
    els.progressFill = document.getElementById("progress-fill");
    els.goalForm = document.getElementById("goal-form");
    els.goalInput = document.getElementById("goal");
    els.addForm = document.getElementById("add-form");
    els.nameInput = document.getElementById("food-name");
    els.caloriesInput = document.getElementById("calories");
    els.mealInput = document.getElementById("meal");
    els.formError = document.getElementById("form-error");
    els.entries = document.getElementById("entries");
    els.emptyState = document.getElementById("empty-state");
    els.resetDay = document.getElementById("reset-day");
    els.predefined = document.getElementById("predefined");
    els.addPredefined = document.getElementById("add-predefined");
    els.themeToggle = document.getElementById("theme-toggle");
    els.calorieNeeds = document.getElementById("calorie-needs");
    els.calorieNeedsForm = document.getElementById("calorie-needs-form");
    els.needsAge = document.getElementById("needs-age");
    els.needsSex = document.getElementById("needs-sex");
    els.needsLifestyle = document.getElementById("needs-lifestyle");
    els.needsWeight = document.getElementById("needs-weight");
    els.needsHeight = document.getElementById("needs-height");
    els.calorieNeedsResult = document.getElementById("calorie-needs-result");

    els.today.textContent = formatDateLabel(new Date());

    initTheme();

    var state = load();
    els.goalInput.value = String(state.goal);
    restoreCalorieNeedsFields(state);

    /* Goal form */
    els.goalForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var goal = parseNonNegative(els.goalInput.value);
      if (goal === null) {
        els.goalInput.value = String(state.goal);
        return;
      }
      state.goal = goal;
      els.goalInput.value = String(goal);
      save(state);
      render(state);
    });

    /* Add-food form */
    els.addForm.addEventListener("submit", function (event) {
      event.preventDefault();
      clearError();

      var calories = parseNonNegative(els.caloriesInput.value);
      if (calories === null) {
        showError("Please enter a calorie amount of 0 or more.");
        els.caloriesInput.focus();
        return;
      }

      var key = todayKey();
      if (!state.days[key]) state.days[key] = [];
      state.days[key].push({
        id: newId(),
        name: els.nameInput.value.trim(),
        calories: calories,
        meal: els.mealInput.value
      });

      save(state);
      render(state);
      els.addForm.reset();
      els.nameInput.focus();
    });

    /* Remove entry (event delegation) */
    els.entries.addEventListener("click", function (event) {
      var btn = event.target.closest("[data-remove]");
      if (!btn) return;
      var key = todayKey();
      var id = btn.getAttribute("data-remove");
      var list = state.days[key] || [];
      state.days[key] = list.filter(function (e) { return e.id !== id; });
      save(state);
      render(state);
    });

    /* Reset today */
    els.resetDay.addEventListener("click", function () {
      if (!window.confirm("Remove all foods added today?")) return;
      state.days[todayKey()] = [];
      save(state);
      render(state);
    });

    /* Predefined products dropdown */
    if (els.predefined) {
      var opts = ['<option value="" selected>Choose a product\u2026</option>'];
      PREDEFINED_PRODUCTS.forEach(function (p) {
        opts.push(
          '<option value="' + escapeHtml(p.id) + '">' +
            escapeHtml(p.name) + " \u2014 " + kcal(p.calories) + " kcal" +
            (p.portion ? " (" + escapeHtml(p.portion) + ")" : "") +
          "</option>"
        );
      });
      els.predefined.innerHTML = opts.join("");
    }

    if (els.addPredefined && els.predefined) {
      els.addPredefined.addEventListener("click", function () {
        var product = findProduct(els.predefined.value);
        if (!product) return;
        var key = todayKey();
        if (!state.days[key]) state.days[key] = [];
        state.days[key].push({
          id: newId(),
          name: product.name,
          calories: product.calories,
          meal: (els.mealInput && els.mealInput.value) || "Snack"
        });
        save(state);
        render(state);
        els.predefined.value = "";
      });
    }

    /* Calculate daily calorie needs (first step) -> set daily goal.
       Once calculated + goal set, fold the section; it can be reopened
       for recalculation at any time with the entered values prefilled. */
    if (els.calorieNeedsForm) {
      els.calorieNeedsForm.addEventListener("submit", function (event) {
        event.preventDefault();
        var fields = {
          age: els.needsAge && els.needsAge.value,
          sex: els.needsSex && els.needsSex.value,
          lifestyle: els.needsLifestyle && els.needsLifestyle.value,
          weightKg: els.needsWeight && els.needsWeight.value,
          heightCm: els.needsHeight && els.needsHeight.value
        };
        var kcalTarget = calculateDailyCalories({
          age: fields.age,
          sex: fields.sex,
          lifestyle: fields.lifestyle,
          weightKg: fields.weightKg,
          heightCm: fields.heightCm
        });

        if (kcalTarget === null || !isFinite(kcalTarget) || kcalTarget <= 0) {
          showCalorieNeedsResult("Please enter valid numbers for age, weight and height.", true);
          setCalorieNeedsExpanded(true);   // keep it open to fix the input
          return;
        }

        // set optimal daily calorie intake as the goal
        state.goal = kcalTarget;
        state.calorieNeeds = {
          completed: true,
          result: kcalTarget,
          fields: normalizeCalorieNeedsFields(fields)
        };
        if (els.goalInput) els.goalInput.value = String(kcalTarget);
        save(state);
        render(state);

        showCalorieNeedsResult(calorieNeedsSuccessMessage(kcalTarget), false);
        setCalorieNeedsExpanded(false);   // fold once calculated + goal set
      });
    }

    render(state);

    /* Calorie needs: folded once calculated + goal set; always reopenable. */
    setCalorieNeedsExpanded(!calorieNeedsCompleted(state));
    if (calorieNeedsCompleted(state) && els.calorieNeedsResult) {
      var savedNeedsResult = state.calorieNeeds.result;
      if (savedNeedsResult !== null && isFinite(savedNeedsResult) && savedNeedsResult > 0) {
        showCalorieNeedsResult(calorieNeedsSuccessMessage(savedNeedsResult), false);
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
