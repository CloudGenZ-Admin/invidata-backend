import os from 'os';
import checkDiskSpaceLib from 'check-disk-space'; 
import path from 'path'; 


const diskPath = path.join(process.cwd()); 

export async function checkDiskSpace(requiredMB = 50) {
    try {
        const diskSpace = await checkDiskSpaceLib(diskPath);
        const freeMB = diskSpace.free / (1024 * 1024);

        if (freeMB < requiredMB) {
            throw new Error(`Server disk space is critically low. Required: ${requiredMB}MB, Available: ${freeMB.toFixed(2)}MB`);
        }
    } catch (err) {
        // Log the original error for debugging, but throw a user-friendly message
        console.error("Disk space check utility failed:", err);
        throw new Error('Could not verify disk space. Please contact support.');
    }
}