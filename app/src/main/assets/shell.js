"use strict";

const byId = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);
const layers = [];
const confirmation = byId("appConfirmModal");
let cancelConfirmation;
let noticeTimer;
let toastTimer;

// Same completion rule as the source app, including the reduced-motion fallback.
function afterUiMotion(element, done) {
  const toMs = value => Number.parseFloat(value) * (value.trim().endsWith("ms") ? 1 : 1000);
  const style = getComputedStyle(element);
  const duration = toMs(style.animationDuration.split(",")[0]) + toMs(style.animationDelay.split(",")[0]);
  const timer = setTimeout(finish, Number.isFinite(duration) && duration > 1 ? duration + 40 : 0);
  function onEnd(event) {
    if (event.target === element) finish();
  }
  function cancel() {
    clearTimeout(timer);
    element.removeEventListener("animationend", onEnd);
  }
  function finish() {
    cancel();
    done();
  }
  element.addEventListener("animationend", onEnd);
  return cancel;
}

function openOverlay(id) {
  const layer = byId(id);
  if (layers.some(entry => entry.layer === layer)) return;
  layer.cancelHide?.();
  const previous = layers.at(-1)?.layer || byId("trainingPage");
  const trigger = document.activeElement;
  layers.push({layer, trigger});
  previous.inert = true;
  layer.inert = false;
  layer.classList.remove("hidden", "closing");
  document.body.classList.add("overlay-open");
  layer.querySelector("button:not([hidden]):not(:disabled)")?.focus({preventScroll: true});
}

function closeOverlay(id, afterClose) {
  const top = layers.at(-1);
  if (top?.layer.id !== id) return;
  layers.pop();
  top.layer.inert = true;
  top.layer.classList.add("closing");
  top.layer.cancelHide = afterUiMotion(top.layer, () => {
    top.layer.classList.add("hidden");
    top.layer.classList.remove("closing");
    top.layer.inert = false;
    top.layer.cancelHide = null;
  });
  const previous = layers.at(-1)?.layer || byId("trainingPage");
  previous.inert = false;
  document.body.classList.toggle("overlay-open", layers.length > 0);
  top.trigger?.focus({preventScroll: true});
  afterClose?.();
}

function appConfirm(title, text, {okText = "确定", cancelText = "取消", danger = true} = {}) {
  cancelConfirmation?.();
  byId("appConfirmTitle").textContent = title;
  byId("appConfirmText").textContent = text;
  const ok = byId("appConfirmOk");
  const cancel = byId("appConfirmCancel");
  ok.textContent = okText;
  cancel.textContent = cancelText;
  ok.className = "modal-btn " + (danger ? "danger" : "ghost");
  cancel.className = "modal-btn " + (danger ? "ghost" : "danger");
  openOverlay(confirmation.id);
  cancel.focus({preventScroll: true});
  return new Promise(resolve => {
    function done(result) {
      cancelConfirmation = undefined;
      ok.onclick = cancel.onclick = confirmation.onclick = null;
      closeOverlay(confirmation.id);
      resolve(result);
    }
    cancelConfirmation = () => done(false);
    ok.onclick = () => done(true);
    cancel.onclick = cancelConfirmation;
    confirmation.onclick = event => {
      if (event.target === confirmation) cancelConfirmation();
    };
  });
}

function showSnackbar({text, actionLabel, onAction}) {
  byId("toast").classList.remove("show");
  const box = byId("snack");
  const action = byId("snackAct");
  function hide() {
    clearTimeout(noticeTimer);
    box.classList.remove("show");
    action.hidden = true;
    action.onclick = null;
  }
  clearTimeout(noticeTimer);
  byId("snackText").textContent = text;
  action.hidden = !actionLabel;
  action.textContent = actionLabel || "";
  action.onclick = actionLabel ? () => { hide(); onAction(); } : null;
  box.classList.add("show");
  noticeTimer = setTimeout(hide, actionLabel ? 5000 : 1800);
}

function toast(text) {
  const message = byId("toast");
  clearTimeout(toastTimer);
  message.textContent = text;
  message.classList.add("show");
  toastTimer = setTimeout(() => message.classList.remove("show"), 1800);
}

window.trainingBack = function () {
  if (cancelConfirmation) {
    cancelConfirmation();
    return true;
  }
  if (window.FitnessUI.closeSelect(true)) return true;
  const top = layers.at(-1)?.layer;
  if (top?.id === "fitForm") {
    const menu=top.querySelector(".fit-editor-menu[open]");
    if (menu) menu.open=false;
    else requestFitClose();
  }
  else if (top?.id==="fitActionView") window.FitnessUI.closeAction();
  else if (top) closeOverlay(top.id);
  else if (window.FitnessUI.backLibrary()) return true;
  else if (byId("fitRecordPanel").hidden) window.FitnessUI.selectPage("record");
  else if (calendar.picking || calendar.expanded) {
    if (calendar.picking) calendar.picking = false;
    else calendar.expanded = false;
    calRender();
  } else return false;
  return true;
};

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !event.defaultPrevented &&
      !event.target.closest(".closing") && window.trainingBack()) {
    event.preventDefault();
    event.stopPropagation();
  }
  if (event.key === "Tab" && layers.at(-1)?.layer.id === "fitCalHelpView") {
    event.preventDefault();
    byId("fitCalHelpClose").focus({preventScroll:true});
  }
});
