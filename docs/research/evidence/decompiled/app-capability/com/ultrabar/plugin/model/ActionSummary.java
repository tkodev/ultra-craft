package com.ultrabar.plugin.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.Objects;

/* JADX INFO: loaded from: classes3.dex */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ActionSummary {
    public String actionId;
    public String description;
    public final int features;
    public String name;

    public ActionSummary(Features... featuresArr) {
        Objects.requireNonNull(featuresArr, "features must not be null");
        int iCode = 0;
        for (Features features : featuresArr) {
            iCode |= features.code();
        }
        this.features = iCode;
    }

    public ActionSummary() {
        this(Features.CALL);
    }

    public boolean supports(Features features) {
        return (this.features & features.code()) != 0;
    }

    public boolean supportsAll(Features... featuresArr) {
        for (Features features : featuresArr) {
            if (!supports(features)) {
                return false;
            }
        }
        return true;
    }
}