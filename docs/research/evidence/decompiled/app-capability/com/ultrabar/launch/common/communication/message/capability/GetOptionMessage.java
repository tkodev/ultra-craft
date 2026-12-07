package com.ultrabar.launch.common.communication.message.capability;

import com.ultrabar.launch.common.communication.message.IMessage;
import com.ultrabar.launch.common.communication.message.IReply;
import com.ultrabar.launch.common.communication.message.base.AbstractBaseMessage;
import com.ultrabar.launch.common.communication.message.base.MessageContext;
import com.ultrabar.launch.common.manager.PluginServerManager;
import com.ultrabar.plugin.model.GetOptionsResultPayload;
import java.util.Map;
import java.util.function.BiConsumer;

/* JADX INFO: loaded from: classes3.dex */
public class GetOptionMessage extends AbstractBaseMessage implements IMessage {

    public static class Request {
        public String actionId;
        public String cursor;
        public String describeId;
        public int limit = 10;
        public String packageName;
        public Map<String, Object> params;
        public String searchText;
    }

    @Override // com.ultrabar.launch.common.communication.message.IMessage
    public void onMessage(MessageContext messageContext, final IReply iReply) {
        Request request = (Request) messageContext.parseObj(Request.class);
        PluginServerManager.getInstance().getOptions(request.packageName, request.actionId, request.describeId, request.searchText, request.cursor, request.limit, request.params).whenComplete(new BiConsumer() { // from class: com.ultrabar.launch.common.communication.message.capability.GetOptionMessage$$ExternalSyntheticLambda0
            @Override // java.util.function.BiConsumer
            public final void accept(Object obj, Object obj2) {
                this.f$0.m514lambda$onMessage$0$comultrabarlaunchcommoncommunicationmessagecapabilityGetOptionMessage(iReply, (GetOptionsResultPayload) obj, (Throwable) obj2);
            }
        });
    }

    /* JADX INFO: renamed from: lambda$onMessage$0$com-ultrabar-launch-common-communication-message-capability-GetOptionMessage, reason: not valid java name */
    /* synthetic */ void m514lambda$onMessage$0$comultrabarlaunchcommoncommunicationmessagecapabilityGetOptionMessage(IReply iReply, GetOptionsResultPayload getOptionsResultPayload, Throwable th) {
        if (th != null) {
            failure(iReply, th.getMessage());
        } else {
            success(iReply, getOptionsResultPayload);
        }
    }
}