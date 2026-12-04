/*
    UKSF: Athena plan upload removed. Nothing is sent.
*/
params [["_mode", "tick"]];
[false, ""] select (_mode isEqualTo "state")
