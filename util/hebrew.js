// Hebrew counts: one reads "מתכון אחד", the rest "3 מתכונים".
export const count = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
