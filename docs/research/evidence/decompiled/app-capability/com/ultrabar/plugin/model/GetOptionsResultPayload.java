package com.ultrabar.plugin.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.Map;

/* JADX INFO: loaded from: classes3.dex */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class GetOptionsResultPayload extends ReplyPayload {
    public Map<String, Object> details;
    public Boolean hasMore;
    public List<Label> items;
    public String nextCursor;
}