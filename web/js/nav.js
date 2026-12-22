// Header navigation: two drop-down menus and, on small screens, a drawer.
// The same `is-open` class drives both layouts; the stylesheet decides whether
// a menu floats under the header or unfolds inside the drawer.

const CLOSE_DELAY = 180;

export function initNavigation(head) {
  if (!head) return;
  const burger = head.querySelector(".burger");
  const menus = [...head.querySelectorAll("[data-menu]")].map((item) => ({
    item,
    trigger: item.querySelector(".nav__trigger"),
    timer: 0,
  }));
  const floating = window.matchMedia("(min-width: 1041px)");

  const setOpen = (menu, open) => {
    clearTimeout(menu.timer);
    menu.item.classList.toggle("is-open", open);
    menu.trigger.setAttribute("aria-expanded", String(open));
  };
  const closeAll = (except) => menus.forEach((menu) => menu !== except && setOpen(menu, false));
  const setDrawer = (open) => {
    head.classList.toggle("is-open", open);
    burger.setAttribute("aria-expanded", String(open));
  };

  menus.forEach((menu) => {
    let pointer = "";
    menu.trigger.addEventListener("pointerdown", (event) => { pointer = event.pointerType; });
    menu.trigger.addEventListener("click", (event) => {
      // A mouse has already opened the menu by hovering: a click must not close it again.
      const hovering = floating.matches && pointer === "mouse" && event.detail > 0;
      const open = hovering || !menu.item.classList.contains("is-open");
      if (floating.matches) closeAll(menu);
      setOpen(menu, open);
      pointer = "";
    });
    menu.item.addEventListener("pointerenter", (event) => {
      if (!floating.matches || event.pointerType !== "mouse") return;
      closeAll(menu);
      setOpen(menu, true);
    });
    menu.item.addEventListener("pointerleave", (event) => {
      if (!floating.matches || event.pointerType !== "mouse") return;
      menu.timer = setTimeout(() => setOpen(menu, false), CLOSE_DELAY);
    });
    menu.item.addEventListener("focusout", (event) => {
      if (floating.matches && !menu.item.contains(event.relatedTarget)) setOpen(menu, false);
    });
  });

  burger?.addEventListener("click", () => setDrawer(!head.classList.contains("is-open")));

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const open = menus.find((menu) => menu.item.classList.contains("is-open"));
    if (open) {
      setOpen(open, false);
      open.trigger.focus();
    } else if (head.classList.contains("is-open")) {
      setDrawer(false);
      burger.focus();
    }
  });
  document.addEventListener("pointerdown", (event) => {
    if (floating.matches && !head.contains(event.target)) closeAll();
  });
  floating.addEventListener("change", () => {
    closeAll();
    setDrawer(false);
  });
}
