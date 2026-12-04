/*
    UKSF: Athena administration notices removed. The list is always empty.
*/
params [["_mode", "check"]];
[false, []] select (_mode isEqualTo "list")
