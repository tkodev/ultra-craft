#import <Foundation/Foundation.h>
#include <mach/mach.h>
#include <sys/sysctl.h>
#include <net/if.h>
#include <net/route.h>
#include <math.h>

// Local aggregate measurements only. No device connection, addresses, paths,
// process inventory, or credentials are emitted.
int main(void) {
  @autoreleasepool {
    NSMutableDictionary *result = [NSMutableDictionary dictionary];
    mach_port_t host = mach_host_self();
    host_cpu_load_info_data_t cpu;
    mach_msg_type_number_t cpuCount = HOST_CPU_LOAD_INFO_COUNT;
    if (host_statistics(host, HOST_CPU_LOAD_INFO, (host_info_t)&cpu, &cpuCount) == KERN_SUCCESS) {
      result[@"cpuTicks"] = @{@"user": @(cpu.cpu_ticks[CPU_STATE_USER]), @"system": @(cpu.cpu_ticks[CPU_STATE_SYSTEM]), @"idle": @(cpu.cpu_ticks[CPU_STATE_IDLE]), @"nice": @(cpu.cpu_ticks[CPU_STATE_NICE])};
    }
    uint64_t total = 0; size_t totalSize = sizeof(total); vm_size_t pageSize = 0;
    vm_statistics64_data_t memory; mach_msg_type_number_t memoryCount = HOST_VM_INFO64_COUNT;
    if (sysctlbyname("hw.memsize", &total, &totalSize, NULL, 0) == 0 && total > 0 && host_page_size(host, &pageSize) == KERN_SUCCESS && host_statistics64(host, HOST_VM_INFO64, (host_info64_t)&memory, &memoryCount) == KERN_SUCCESS) {
      double used = ((double)memory.active_count + memory.wire_count + memory.compressor_page_count) * pageSize;
      result[@"MEMORY"] = @(lround(fmin(100, used * 100.0 / total)));
    }
    mach_port_deallocate(mach_task_self(), host);
    NSError *error = nil;
    NSDictionary *volume = [[NSURL fileURLWithPath:@"/"] resourceValuesForKeys:@[NSURLVolumeTotalCapacityKey, NSURLVolumeAvailableCapacityForImportantUsageKey] error:&error];
    NSNumber *capacity = volume[NSURLVolumeTotalCapacityKey], *available = volume[NSURLVolumeAvailableCapacityForImportantUsageKey];
    if (!error && capacity && available && capacity.longLongValue > 0 && available.longLongValue >= 0) {
      result[@"STORAGE"] = @(lround(fmax(0, fmin(100, (capacity.doubleValue - available.doubleValue) * 100.0 / capacity.doubleValue))));
    }
    // IFINFO2 supplies 64-bit counters, avoiding the older desktop's 32-bit
    // if_data overflow. Match its UP/non-loopback/non-utun selection.
    int mib[] = {CTL_NET, PF_ROUTE, 0, 0, NET_RT_IFLIST2, 0}; size_t length = 0;
    if (sysctl(mib, 6, NULL, &length, NULL, 0) == 0 && length > 0 && length <= 4 * 1024 * 1024) {
      char *buffer = malloc(length);
      if (buffer && sysctl(mib, 6, buffer, &length, NULL, 0) == 0) {
        uint64_t received = 0, sent = 0; BOOL valid = YES;
        for (size_t offset = 0; offset < length;) {
          // Route messages share only length/version/type; address records are
          // smaller than if_msghdr and must be skipped rather than rejected.
          if (length - offset < 4) { valid = NO; break; }
          struct if_msghdr *header = (struct if_msghdr *)(buffer + offset);
          if (header->ifm_msglen < 4 || header->ifm_msglen > length - offset) { valid = NO; break; }
          if (header->ifm_type == RTM_IFINFO2 && header->ifm_msglen >= sizeof(struct if_msghdr2)) {
            struct if_msghdr2 *entry = (struct if_msghdr2 *)header; char name[IF_NAMESIZE];
            if ((entry->ifm_flags & IFF_UP) && !(entry->ifm_flags & IFF_LOOPBACK) && if_indextoname(entry->ifm_index, name) && strncmp(name, "utun", 4) != 0) {
              received += entry->ifm_data.ifi_ibytes; sent += entry->ifm_data.ifi_obytes;
            }
          }
          offset += header->ifm_msglen;
        }
        if (valid) result[@"NETWORK"] = @{@"totalReceived": @(received), @"totalSent": @(sent)};
      }
      free(buffer);
    }
    error = nil;
    NSData *data = [NSJSONSerialization dataWithJSONObject:result options:0 error:&error];
    if (!data || error) return 1;
    fwrite(data.bytes, 1, data.length, stdout); fputc('\n', stdout);
    return 0;
  }
}
