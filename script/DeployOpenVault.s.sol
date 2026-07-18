// SPDX-License-Identifier: MIT
pragma solidity ^0.8.13;

import "forge-std/Script.sol";
import "../src/OpenVault.sol"; // adjust path if your contract is elsewhere

contract DeployOpenVault is Script {
    function run() external {
        // Start broadcasting transactions
        vm.startBroadcast();

        // Deploy your contract
        OpenVault vault = new OpenVault();

        // Log the deployed address
        console2.log("OpenVault deployed at:", address(vault));

        // Stop broadcasting
        vm.stopBroadcast();
    }
}
