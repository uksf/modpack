/*
    UKSF: battery simulation removed, so the power bank does nothing.
*/
params [["_act", "has"]];
switch (_act) do {
    case "rate": { 0 };
    case "label": { "" };
    default { false };
}
