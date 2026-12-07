// Native Unicode events leave every clipboard representation untouched.
#include <ApplicationServices/ApplicationServices.h>
#import <AppKit/AppKit.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
int main(int argc,char **argv) {
 @autoreleasepool {
  if(argc>2||(argc==2&&strcmp(argv[1],"--check")&&strcmp(argv[1],"--diagnose")))return 64;
  if(!CGPreflightPostEventAccess())return 77;
  if(argc==2&&!strcmp(argv[1],"--diagnose")){
    printf("{\"accessibilityTrusted\":%s,\"foregroundPid\":%d}\n",AXIsProcessTrusted()?"true":"false",NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier);
    return 0;
  }
  if(argc==2)return 0;
  UInt8 input[81];size_t size=fread(input,1,sizeof(input),stdin);
  if(ferror(stdin)||size==0||size==sizeof(input))return 64;
  CFStringRef text=CFStringCreateWithBytes(NULL,input,size,kCFStringEncodingUTF8,false);
  if(!text)return 64;
  CFIndex count=CFStringGetLength(text);if(count<1||count>20){CFRelease(text);return 64;}
  UniChar chars[20];CFStringGetCharacters(text,CFRangeMake(0,count),chars);CFRelease(text);
  for(CFIndex i=0;i<count;i++)if(chars[i]<32||(chars[i]>=127&&chars[i]<=159)||chars[i]==0x2028||chars[i]==0x2029)return 64;
  CGEventSourceRef source=CGEventSourceCreate(kCGEventSourceStatePrivate);
  if(!source)return 70;
  CGEventRef down=CGEventCreateKeyboardEvent(source,0,true),up=CGEventCreateKeyboardEvent(source,0,false);CFRelease(source);
  if(!down||!up){if(down)CFRelease(down);if(up)CFRelease(up);return 70;}
  CGEventSetFlags(down,0);CGEventSetFlags(up,0);
  CGEventKeyboardSetUnicodeString(down,count,chars);CGEventKeyboardSetUnicodeString(up,count,chars);
  NSRunningApplication *target=NSWorkspace.sharedWorkspace.frontmostApplication;
  pid_t targetPid=target.processIdentifier;
  if(!target||target.terminated||targetPid<=0){CFRelease(down);CFRelease(up);return 75;}
  CGEventPostToPid(targetPid,down);CGEventPostToPid(targetPid,up);CFRelease(down);CFRelease(up);
  usleep(100000);
  return 0; // Posted only: macOS has no focused-app insertion acknowledgement.
}
}
