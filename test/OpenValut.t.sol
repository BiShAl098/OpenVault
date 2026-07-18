// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.13;

import "forge-std/Test.sol";
import "../src/OpenVault.sol";

contract OpenVaultTest is Test {
    OpenVault vault;

    function setUp() public {
        vault = new OpenVault();
    }

    function testStoreAndGetFiles() public {
        vault.storeFile(address(this), "ipfs://Qm123...");
        string[] memory files = vault.getFiles(address(this));
        assertEq(files[0], "ipfs://Qm123...");
    }

    function testGrantAccess() public {
        address other = address(0xBEEF);
        vault.grantAccess(other);
        vault.storeFile(address(this), "ipfs://Qm456...");
        vm.prank(other);
        string[] memory files = vault.getFiles(address(this));
        assertEq(files[0], "ipfs://Qm456...");
    }

    function testRevokeAccess() public {
        address other = address(0xCAFE);
        vault.grantAccess(other);
        vault.revokeAccess(other);
        vault.storeFile(address(this), "ipfs://Qm789...");
        vm.prank(other);
        vm.expectRevert(OpenVault.AccessDenied.selector);
        vault.getFiles(address(this));
    }
}
