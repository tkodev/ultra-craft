package com.ultrabar.plugin.model;

import androidx.constraintlayout.core.motion.utils.TypedValues;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

/* JADX INFO: loaded from: classes3.dex */
public enum ParameterType implements WireEnum {
    TEXT("text"),
    TEXTAREA("textarea"),
    NUMBER("number"),
    BOOLEAN(TypedValues.Custom.S_BOOLEAN),
    SELECT("select"),
    MULTI_SELECT("multi_select");

    private final String wireName;

    ParameterType(String str) {
        this.wireName = str;
    }

    @Override // com.ultrabar.plugin.model.WireEnum
    @JsonValue
    public String wireName() {
        return this.wireName;
    }

    @JsonCreator
    public static ParameterType fromWire(String str) {
        return (ParameterType) Enums.fromWire(values(), str);
    }
}