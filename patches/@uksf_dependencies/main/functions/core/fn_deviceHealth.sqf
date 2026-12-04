/*
    UKSF: phone damage and battery simulation removed. The phone is always healthy.
*/
createHashMapFromArray [["state", "OK"], ["damage", 0], ["crack", 0], ["offLeft", 0], ["reason", ""], ["offUntil", -1], ["offFrom", -1], ["parts", createHashMapFromArray (["scratch", "pixels", "battery", "audio", "gps", "antenna"] apply { [_x, 0] })]]
