/*
    UKSF: screen damage removed. No faults exist, so every list is empty.
*/
params [["_mode", "list"]];
switch (_mode) do {
    case "layers": { ["panel", "glass", "liquid", "blood", "glare", "corner"] };
    case "catalog";
    case "list";
    case "rows": { [] };
    case "causes": { createHashMap };
    case "export": { [0, 0, []] };
    case "level";
    case "impact": { 0 };
    default { false };
}
