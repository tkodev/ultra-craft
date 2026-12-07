package com.ultrabar.plugin.model;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

/* JADX INFO: loaded from: classes3.dex */
public enum OptionProvider implements WireEnum {
    STATIC("static"),
    REMOTE("remote");

    private final String wireName;

    OptionProvider(String str) {
        this.wireName = str;
    }

    @Override // com.ultrabar.plugin.model.WireEnum
    @JsonValue
    public String wireName() {
        return this.wireName;
    }

    @JsonCreator
    public static OptionProvider fromWire(String str) {
        return (OptionProvider) Enums.fromWire(values(), str);
    }
}