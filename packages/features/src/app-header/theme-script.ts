/** Apply the saved appearance before the first paint. */
export const themeScript = `try{if(localStorage.getItem("theme")==="light")document.documentElement.dataset.theme="light"}catch{document.documentElement.dataset.theme="dark"}`;
