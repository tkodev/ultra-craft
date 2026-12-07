package com.ultrabar.plugin.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.Map;

/* JADX INFO: loaded from: classes3.dex */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class DescribeResultPayload extends ReplyPayload {
    public String actionId;
    public Map<String, Object> details;
    public List<ParameterSpec> parameters;

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public static class OptionSpec {
        public List<Label> items;
        public OptionProvider provider;
        public Boolean searchable;
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public static class ParameterSpec {
        public List<String> dependsOn;
        public String id;
        public Integer maxLength;
        public String name;
        public OptionSpec options;
        public String placeholder;
        public Boolean required;
        public ParameterType type;
    }

    public DescribeResultPayload() {
    }

    public DescribeResultPayload(Boolean bool, Map<String, Object> map, ErrorInfo errorInfo) {
        this.success = bool;
        this.details = map;
        this.error = errorInfo;
    }
}