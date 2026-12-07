package com.ultrabar.launch.common.communication.message.capability;

import com.ultrabar.launch.common.communication.message.IMessage;
import com.ultrabar.launch.common.communication.message.IReply;
import com.ultrabar.launch.common.communication.message.base.AbstractBaseMessage;
import com.ultrabar.launch.common.communication.message.base.MessageContext;
import com.ultrabar.launch.common.manager.PluginServerManager;
import com.ultrabar.plugin.model.DescribeResultPayload;
import java.util.function.BiConsumer;

/* JADX INFO: loaded from: classes3.dex */
public class GetParamMessage extends AbstractBaseMessage implements IMessage {

    public static class Request {
        public String actionId;
        public String packageName;
    }

    @Override // com.ultrabar.launch.common.communication.message.IMessage
    public void onMessage(MessageContext messageContext, final IReply iReply) {
        Request request = (Request) messageContext.parseObj(Request.class);
        PluginServerManager.getInstance().getDescribe(request.packageName, request.actionId).whenComplete(new BiConsumer() { // from class: com.ultrabar.launch.common.communication.message.capability.GetParamMessage$$ExternalSyntheticLambda0
            @Override // java.util.function.BiConsumer
            public final void accept(Object obj, Object obj2) {
                this.f$0.m515lambda$onMessage$0$comultrabarlaunchcommoncommunicationmessagecapabilityGetParamMessage(iReply, (DescribeResultPayload) obj, (Throwable) obj2);
            }
        });
    }

    /* JADX INFO: renamed from: lambda$onMessage$0$com-ultrabar-launch-common-communication-message-capability-GetParamMessage, reason: not valid java name */
    /* synthetic */ void m515lambda$onMessage$0$comultrabarlaunchcommoncommunicationmessagecapabilityGetParamMessage(IReply iReply, DescribeResultPayload describeResultPayload, Throwable th) {
        if (th != null) {
            failure(iReply, th.getMessage());
        } else {
            success(iReply, describeResultPayload.parameters);
        }
    }
}