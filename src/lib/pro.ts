// [pro] The switch to charge one day for the «extra» of the forecasts (the
// owner, 7-dic-2026). OFF: everything is free and the page is exactly as
// without it (<ProOnly> draws its children as they are). ON: what is wrapped
// in <ProOnly> (components/pro-only.tsx) is not sent at all, and a notice
// takes its place. There are no accounts yet: turning it on today would hide
// it from EVERYONE, so it stays off until there is a way to be Pro.
//
// What goes behind it (forecasts-block.tsx): the exact %, the model against
// the bookmakers and the breakdown of the why. What never does: the
// favourite, the confidence tier and hit or miss.
export const PRO_GATE_ENABLED = false;

/** What the visitor reads in place of the extra when the switch is on. */
export const PRO_NOTICE = "Disponible en MMA Status Pro";
