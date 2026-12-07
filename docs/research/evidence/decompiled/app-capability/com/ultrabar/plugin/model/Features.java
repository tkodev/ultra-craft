package com.ultrabar.plugin.model;

/* JADX INFO: loaded from: classes3.dex */
public enum Features {
    CALL(1),
    OPEN_ACTIVITY(2),
    REPORT_DATA(4),
    EVENT(8);

    private final int code;

    Features(int i) {
        this.code = i;
    }

    public int code() {
        return this.code;
    }
}