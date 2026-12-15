// The theme choice and the script that applies it before first paint (feature 008,
// specs/008-design-refresh/contracts/theme-persistence.md).
//
// The script is a string so the root layout can inline it in <head> and a unit test can run the very
// same text. It only reads one key, sets `data-theme` for the two valid values and swallows every
// error (storage blocked or throwing): then nothing is set and the system setting applies.

export const THEME_KEY = "gs-theme";

export const THEME_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
